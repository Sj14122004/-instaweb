<?php

namespace App\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

/**
 * Minimal Google Gemini client (REST generateContent) that always returns decoded JSON.
 * Retries temporary failures. If the chosen model still can't answer (busy, out of quota,
 * retired), it switches to the default model once; only if that fails too does it throw
 * AiUnavailableException.
 */
class Gemini
{
    private const RETRY_STATUSES = [429, 500, 502, 503, 504];

    /** Model for this client; null = the default (services.gemini.model). */
    private ?string $model = null;

    /** @var (callable(string $from, string $to, string $reason): void)|null */
    private $onFallback = null;

    public function configured(): bool
    {
        return filled(config('services.gemini.key'));
    }

    /** @return array<string, array{label: string, note: string}> models the owner can pick */
    public static function models(): array
    {
        return config('services.gemini.models', []);
    }

    public static function defaultModel(): string
    {
        return (string) config('services.gemini.model');
    }

    /** "gemini-2.5-flash" -> "Gemini 2.5 Flash" (or the id itself for unlisted models). */
    public static function label(?string $model): string
    {
        $model = $model ?: self::defaultModel();

        return self::models()[$model]['label'] ?? $model;
    }

    /**
     * A client that uses the given model (unknown or empty = the default).
     *
     * @param  (callable(string $from, string $to, string $reason): void)|null  $onFallback  told when we switch models
     */
    public function withModel(?string $model, ?callable $onFallback = null): static
    {
        $copy = clone $this;
        $copy->model = $model && array_key_exists($model, self::models()) ? $model : null;
        $copy->onFallback = $onFallback;

        return $copy;
    }

    /** The model calls go to right now (after a fallback, the default). */
    public function model(): string
    {
        return $this->model ?? self::defaultModel();
    }

    /**
     * @param  bool  $webSearch  let Gemini search Google (grounding). JSON mode can't be combined
     *                           with tools, so the answer is parsed out of plain text instead.
     */
    public function json(string $system, string $prompt, bool $webSearch = false): array
    {
        if (! $this->configured()) {
            throw new AiUnavailableException('GEMINI_API_KEY is not set in backend/.env.');
        }

        $body = [
            'system_instruction' => ['parts' => [['text' => $system]]],
            'contents' => [['role' => 'user', 'parts' => [['text' => $prompt]]]],
            'generationConfig' => ['temperature' => 0.2],
        ];
        if ($webSearch) {
            $body['tools'] = [['google_search' => new \stdClass]];
        } else {
            $body['generationConfig']['responseMimeType'] = 'application/json';
        }

        return $this->run($body, fn (array $parts) => $this->decode($this->text($parts)));
    }

    /**
     * A JSON reply to a conversation (chat assistant).
     *
     * @param  array<int, array{role: 'user'|'model', text: string}>  $turns  oldest first
     * @param  array{mime: string, data: string}|null  $attachment  a file (e.g. a PDF) sent with the latest user turn
     */
    public function converse(string $system, array $turns, ?array $attachment = null): array
    {
        $this->requireKey();

        $contents = array_map(fn ($t) => ['role' => $t['role'], 'parts' => [['text' => $t['text']]]], $turns);
        if ($attachment) {
            // Put the file before the text of the newest user message.
            for ($i = count($contents) - 1; $i >= 0; $i--) {
                if ($contents[$i]['role'] === 'user') {
                    array_unshift($contents[$i]['parts'], ['inline_data' => ['mime_type' => $attachment['mime'], 'data' => base64_encode($attachment['data'])]]);
                    break;
                }
            }
        }

        return $this->run([
            'system_instruction' => ['parts' => [['text' => $system]]],
            'contents' => $contents,
            'generationConfig' => ['temperature' => 0.4, 'responseMimeType' => 'application/json'],
        ], fn (array $parts) => $this->decode($this->text($parts)));
    }

    /** The words spoken in an audio clip ('' when nothing was said). */
    public function transcribe(string $audio, string $mime): string
    {
        $this->requireKey();

        $result = $this->run([
            'contents' => [['role' => 'user', 'parts' => [
                ['inline_data' => ['mime_type' => $mime, 'data' => base64_encode($audio)]],
                ['text' => 'Transcribe this audio exactly, in the language spoken. Reply with only the words spoken, no notes. If nothing is said, reply with an empty string.'],
            ]]],
            'generationConfig' => ['temperature' => 0],
        ], fn (array $parts) => ['text' => trim($this->text($parts), " \n\t\"")]);

        return $result['text'];
    }

    /**
     * Spoken audio for a text, with a Gemini text-to-speech model.
     *
     * @return array{audio: string, mime: string} WAV bytes
     */
    public function speak(string $text, string $model, string $voice): array
    {
        $this->requireKey();
        $body = [
            'contents' => [['role' => 'user', 'parts' => [['text' => 'Read this aloud in a warm, friendly, clear voice: '.$text]]]],
            'generationConfig' => [
                'responseModalities' => ['AUDIO'],
                'speechConfig' => ['voiceConfig' => ['prebuiltVoiceConfig' => ['voiceName' => $voice]]],
            ],
        ];

        return $this->send($model, $body, 2, function (array $parts) {
            $data = collect($parts)->pluck('inlineData')->filter()->first();
            if (! $data || empty($data['data'])) {
                return null;
            }
            $bytes = base64_decode($data['data']);
            $mime = strtolower((string) ($data['mimeType'] ?? ''));
            if (str_contains($mime, 'wav')) {
                return ['audio' => $bytes, 'mime' => 'audio/wav'];
            }
            // Raw 16-bit PCM ("audio/L16;rate=24000"): wrap it in a WAV header so browsers can play it.
            $rate = preg_match('/rate=(\d+)/', $mime, $m) ? (int) $m[1] : 24000;

            return ['audio' => self::wav($bytes, $rate), 'mime' => 'audio/wav'];
        });
    }

    /* ---------------------------------------------------------------- internals */

    private function requireKey(): void
    {
        if (! $this->configured()) {
            throw new AiUnavailableException('GEMINI_API_KEY is not set in backend/.env.');
        }
    }

    /** The chosen model, then (if it can't answer) the default model for the rest of this job. */
    private function run(array $body, callable $parse): array
    {
        try {
            // With a fallback model ready, give up on a busy model sooner.
            return $this->send($this->model(), $body, $this->model() === self::defaultModel() ? 3 : 2, $parse);
        } catch (AiUnavailableException $e) {
            $fallback = self::defaultModel();
            if ($this->model() === $fallback) {
                throw $e;
            }
            $from = $this->model();
            $this->model = $fallback;
            if ($this->onFallback) {
                ($this->onFallback)($from, $fallback, $e->getMessage());
            }

            return $this->send($fallback, $body, 3, $parse);
        }
    }

    /**
     * One model, with retries for temporary failures.
     *
     * @param  callable(array $parts): ?array  $parse  null = unreadable answer (retry)
     */
    private function send(string $model, array $body, int $attempts, callable $parse): array
    {
        $url = "https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent";
        $lastError = 'unknown error';

        for ($attempt = 1; $attempt <= $attempts; $attempt++) {
            try {
                $res = Http::withHeaders(['x-goog-api-key' => config('services.gemini.key')])
                    ->timeout(90)
                    ->post($url, $body);
            } catch (ConnectionException $e) {
                $lastError = 'could not connect';
                if ($attempt < $attempts) {
                    sleep(2 ** $attempt);
                }

                continue;
            }

            // Quota used up: retrying won't help, so stop now.
            if ($res->status() === 429 && $res->json('error.status') === 'RESOURCE_EXHAUSTED') {
                throw new AiUnavailableException('the free quota for this AI feature is used up');
            }
            // Model retired or never available for this key: retrying won't help either.
            if ($res->status() === 404) {
                throw new AiUnavailableException("the model {$model} is not available");
            }

            if (in_array($res->status(), self::RETRY_STATUSES, true)) {
                $lastError = "HTTP {$res->status()}";
                if ($attempt < $attempts) {
                    sleep(2 ** $attempt);
                }

                continue;
            }
            if ($res->failed()) {
                $msg = $res->json('error.message') ?? "HTTP {$res->status()}";
                throw new AiUnavailableException("Gemini rejected the request: {$msg}");
            }

            $data = $parse($res->json('candidates.0.content.parts', []) ?? []);
            if ($data !== null) {
                return $data;
            }
            $lastError = 'the AI returned an unreadable answer';
        }

        throw new AiUnavailableException("{$model} is unavailable ({$lastError})");
    }

    private function text(array $parts): string
    {
        return collect($parts)->pluck('text')->filter()->implode('');
    }

    /** 16-bit mono PCM -> WAV file bytes. */
    private static function wav(string $pcm, int $rate): string
    {
        $len = strlen($pcm);

        return 'RIFF'.pack('V', 36 + $len).'WAVE'
            .'fmt '.pack('VvvVVvv', 16, 1, 1, $rate, $rate * 2, 2, 16)
            .'data'.pack('V', $len).$pcm;
    }

    /** Pull the JSON object out of the model's reply (handles ```json fences and extra text). */
    private function decode(string $text): ?array
    {
        $text = trim(preg_replace('/^```(?:json)?|```$/m', '', trim($text)));
        $start = strpos($text, '{');
        $end = strrpos($text, '}');
        if ($start === false || $end === false) {
            return null;
        }
        $data = json_decode(substr($text, $start, $end - $start + 1), true);

        return is_array($data) ? $data : null;
    }
}
