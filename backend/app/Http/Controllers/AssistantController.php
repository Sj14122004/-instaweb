<?php

namespace App\Http\Controllers;

use App\Models\Site;
use App\Services\AiUnavailableException;
use App\Services\Gemini;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;

/**
 * The in-app AI assistant (chat bubble): answers questions about the app and the owner's websites,
 * walks them through the build form, and suggests actions the frontend carries out
 * (open a page, fill or start a build, open the questions). Voice mode adds speech to text and
 * text to speech.
 */
class AssistantController extends Controller
{
    /** What the assistant knows about the app. Kept short: it goes into every request. */
    private const GUIDE = <<<'TXT'
InstaWeb turns what a business owner has into a ready-to-publish website.
- Inputs (any mix): business name + city, Google Business link, up to 8 social links, up to 10 files of 10 MB (PDF, CSV/TXT price lists, JPG/PNG/WEBP photos). Files can only be uploaded on the build form.
- Build: the AI reads files and links, searches the web, keeps only facts that cite a source, then writes the website. Progress and logs are shown live.
- Golden rule: never invent facts. If sources disagree (e.g. two phone numbers) or several businesses share the name, the website shows "Needs your input" and the owner answers questions. Answers are remembered for rebuilds.
- Blocked social sites (Instagram/LinkedIn often block reading): the build continues; paste the details into a TXT/PDF and rebuild.
- Hidden instructions in files are ignored and logged.
- If the AI is down or busy the build switches to the default model; if all fail, inputs are saved and the owner can rebuild later from "Open saved form".
- "Stuck" means the background worker is offline (docker compose up -d starts it).
- Website page: Edit (change any text, services, show/hide photos), Regenerate one section, Publish (public link /s/...), Publish changes, Unpublish. Websites with open questions can't be published or downloaded.
- Dashboard card: See logs, Open website, Download (ZIP with index.html + photos), Delete.
- AI models for building: chosen on the build form; default set in Settings.
- Settings: profile, password, preferences (default city, default AI model, start animations, open website when ready), delete account.
- Help & support page: FAQ and support requests.
TXT;

    private const ACTIONS = ['navigate', 'fill_build_form', 'start_build', 'open_questions', 'show_logs'];

    private const PAGES = ['dashboard', 'build', 'settings', 'help', 'site', 'live'];

    /** Voice options for the chat panel. */
    public function voices(): JsonResponse
    {
        $models = config('services.gemini.tts_models', []);
        $voices = config('services.gemini.voices', []);

        return response()->json([
            'tts_models' => collect($models)->map(fn ($label, $id) => ['id' => $id, 'label' => $label])->values(),
            'voices' => collect($voices)->map(fn ($label, $id) => ['id' => $id, 'label' => $label])->values(),
            'default_tts' => array_key_first($models),
            'default_voice' => array_key_first($voices),
        ]);
    }

    public function chat(Request $request): JsonResponse
    {
        $data = $request->validate([
            'messages' => ['required', 'array', 'min:1', 'max:30'],
            'messages.*.role' => ['required', Rule::in(['user', 'assistant'])],
            'messages.*.text' => ['required', 'string', 'max:2000'],
            'page' => ['nullable', 'string', 'max:200'],
            'voice' => ['sometimes', 'boolean'],
            // Optional PDF the user attached; re-sent with each message while it stays attached.
            'pdf' => ['nullable', 'file', 'mimes:pdf', 'max:10240'],
        ]);
        $user = $request->user();
        $pdf = $request->file('pdf');

        // Gemini wants the conversation to start with the user; keep the latest turns only.
        $turns = array_map(fn ($m) => ['role' => $m['role'] === 'assistant' ? 'model' : 'user', 'text' => $m['text']], array_slice($data['messages'], -16));
        while ($turns && $turns[0]['role'] !== 'user') {
            array_shift($turns);
        }
        abort_if(! $turns, 422, 'Say something first.');

        $sites = Site::where('user_id', $user->id)->latest('id')->limit(25)->get();
        $ai = app(Gemini::class)->withModel($user->preferences()['default_ai_model'] ?: null);

        try {
            $out = $ai->converse(
                $this->systemPrompt($user, $sites, $data['page'] ?? '/', $request->boolean('voice'), $pdf?->getClientOriginalName()),
                $turns,
                $pdf ? ['mime' => 'application/pdf', 'data' => (string) file_get_contents($pdf->getRealPath())] : null,
            );
        } catch (AiUnavailableException) {
            return response()->json([
                'reply' => "Sorry, the AI is unavailable right now, so I can't answer. Everything in your account still works. Try again in a minute, or see Help & support.",
                'action' => null,
                'suggestions' => ['Open Help & support'],
                'unavailable' => true,
            ]);
        }

        $reply = trim((string) ($out['reply'] ?? ''));

        return response()->json([
            'reply' => $reply !== '' ? mb_substr($reply, 0, 3000) : "Sorry, I didn't get that. Could you say it another way?",
            'action' => $this->cleanAction($out['action'] ?? null, $sites),
            'suggestions' => array_values(array_slice(array_filter(array_map(
                fn ($s) => is_string($s) ? mb_substr(trim($s), 0, 60) : null,
                is_array($out['suggestions'] ?? null) ? $out['suggestions'] : [],
            )), 0, 3)),
        ]);
    }

    /** Voice mode: the words in a recorded clip. */
    public function transcribe(Request $request): JsonResponse
    {
        $request->validate(['audio' => ['required', 'file', 'max:10240']]);
        $file = $request->file('audio');

        $mime = strtolower((string) $file->getMimeType());
        $mime = match (true) {
            str_contains($mime, 'webm') => 'audio/webm',
            str_contains($mime, 'ogg') => 'audio/ogg',
            str_contains($mime, 'wav') => 'audio/wav',
            str_contains($mime, 'mp4'), str_contains($mime, 'm4a'), str_contains($mime, 'aac') => 'audio/mp4',
            str_contains($mime, 'mpeg'), str_contains($mime, 'mp3') => 'audio/mpeg',
            default => null,
        };
        abort_unless($mime, 422, 'That recording format is not supported.');

        try {
            $text = app(Gemini::class)
                ->withModel(config('services.gemini.transcribe_model'))
                ->transcribe((string) file_get_contents($file->getRealPath()), $mime);
        } catch (AiUnavailableException) {
            return response()->json(['message' => 'Voice input is unavailable right now. Please type your message instead.'], 503);
        }

        return response()->json(['text' => mb_substr($text, 0, 2000)]);
    }

    /** Voice mode: read a reply aloud (WAV). */
    public function speak(Request $request): Response|JsonResponse
    {
        $data = $request->validate([
            'text' => ['required', 'string', 'max:1500'],
            'model' => ['nullable', Rule::in(array_keys(config('services.gemini.tts_models', [])))],
            'voice' => ['nullable', Rule::in(array_keys(config('services.gemini.voices', [])))],
        ]);
        $model = $data['model'] ?? array_key_first(config('services.gemini.tts_models'));
        $voice = $data['voice'] ?? array_key_first(config('services.gemini.voices'));

        try {
            $out = app(Gemini::class)->speak($this->forSpeech($data['text']), $model, $voice);
        } catch (AiUnavailableException $e) {
            return response()->json(['message' => 'The voice model is unavailable right now.'], 503);
        }

        return response($out['audio'], 200, ['Content-Type' => $out['mime'], 'Cache-Control' => 'no-store']);
    }

    /* ---------------------------------------------------------------- helpers */

    private function systemPrompt($user, $sites, string $page, bool $voice, ?string $pdfName = null): string
    {
        $pdfNote = $pdfName === null ? '' : "\n\nATTACHED PDF: the user attached \"".mb_substr($pdfName, 0, 120)."\" (included with their latest message). "
            .'Read it and use what it says to answer. Facts from the PDF count as given by the user (rule 1). '
            .'If they want a website, take the business name, city and links from the PDF when it has them, and tell them the PDF will be added to the build as a file.';

        $models = collect(Gemini::models())->map(fn ($m, $id) => "{$id} ({$m['label']})")->implode(', ');
        $prefs = $user->preferences();

        $siteLines = $sites->map(function (Site $s) {
            $line = "- id {$s->id}: \"".($s->business_name ?: 'no name')."\"".($s->city ? " in {$s->city}" : '')
                .", status {$s->status}".(in_array($s->status, ['queued', 'running'], true) ? " ({$s->progress}%, {$s->current_step})" : '')
                .', model '.Gemini::label($s->ai_model)
                .($s->published_at ? ", PUBLISHED at /s/{$s->slug}" : ', not published')
                .(is_array($s->content) ? ', website written' : '');
            if ($s->error) {
                $line .= ". Error: {$s->error}";
            }
            foreach ($s->questions ?? [] as $q) {
                $line .= "\n    open question: {$q['question']} Options: ".implode(' | ', $q['options'] ?? []);
            }
            if (in_array($s->status, ['failed', 'needs_input'], true)) {
                foreach ($s->logs()->whereIn('level', ['warn', 'error'])->latest('id')->limit(4)->pluck('message')->reverse() as $msg) {
                    $line .= "\n    log: ".mb_substr($msg, 0, 200);
                }
            }

            return $line;
        })->implode("\n");

        $guide = self::GUIDE;
        $style = $voice
            ? 'VOICE MODE: your reply is read aloud. Use 1-3 short spoken sentences, no lists, no markdown, no URLs, no emojis.'
            : 'Keep replies short and friendly (usually 1-4 sentences). Plain text; simple "-" lists are fine. No markdown headings.';

        return <<<TXT
You are the InstaWeb assistant, a helpful chat inside the InstaWeb website builder. Reply in the user's language.
{$style}

ABOUT THE APP:
{$guide}

{$pdfNote}
THE USER: {$user->name}. Default city: "{$prefs['default_city']}". Current page: {$page}.
AI models for building: {$models}.
THEIR WEBSITES (newest first):
{$siteLines}

RULES:
1. Only state facts that are in this prompt or the conversation. Never invent business details (phone, address, prices, hours) or website status. If you don't know, say so and point to the right page.
2. Never claim you did something unless you return the matching action. You can't edit website text, publish, delete or change settings yourself: tell the user where to do it and offer to open that page.
3. Building a website by chat: ask ONE question at a time, in this order: business name, city, Google Business link (optional), social media links (optional), AI model (optional; default is fine). Skip anything already given. Then summarise and ask whether to fill the build form (needed to add files/photos) or start building now. Return "start_build" ONLY after the user clearly says to start; otherwise use "fill_build_form".
4. Questions a website is waiting on: explain them using the options above; to answer, return "open_questions" with that site id.

Reply with ONLY this JSON:
{"reply":"...", "action": null, "suggestions": ["up to 3 short follow-ups the user might tap"]}
"action" may instead be one of:
{"type":"navigate","to":"dashboard|build|settings|help|site|live","site_id":null}
{"type":"fill_build_form","business_name":"","city":"","google_url":"","social_links":[],"ai_model":""}
{"type":"start_build","business_name":"","city":"","google_url":"","social_links":[],"ai_model":""}
{"type":"open_questions","site_id":0}
{"type":"show_logs","site_id":0}
("site" and "live" need a site_id; "live" only for published sites.)
TXT;
    }

    /** Keep only well-formed actions on the user's own websites. */
    private function cleanAction(mixed $a, $sites): ?array
    {
        if (! is_array($a) || ! in_array($a['type'] ?? null, self::ACTIONS, true)) {
            return null;
        }
        $site = isset($a['site_id']) ? $sites->firstWhere('id', (int) $a['site_id']) : null;
        $str = fn ($v, int $max) => is_scalar($v) ? mb_substr(trim((string) $v), 0, $max) : '';

        switch ($a['type']) {
            case 'navigate':
                $to = $a['to'] ?? '';
                if (! in_array($to, self::PAGES, true)) {
                    return null;
                }
                if (in_array($to, ['site', 'live'], true) && (! $site || ($to === 'live' && ! $site->published_at) || ($to === 'site' && ! is_array($site->content)))) {
                    return null;
                }

                return ['type' => 'navigate', 'to' => $to, 'site_id' => $site?->id, 'slug' => $to === 'live' ? $site->slug : null];

            case 'fill_build_form':
            case 'start_build':
                $links = array_values(array_filter(array_map(fn ($l) => $str($l, 2048), array_slice(is_array($a['social_links'] ?? null) ? $a['social_links'] : [], 0, 8))));
                $out = [
                    'type' => $a['type'],
                    'business_name' => $str($a['business_name'] ?? '', 255),
                    'city' => $str($a['city'] ?? '', 255),
                    'google_url' => $str($a['google_url'] ?? '', 2048),
                    'social_links' => $links,
                    'ai_model' => array_key_exists($a['ai_model'] ?? '', Gemini::models()) ? $a['ai_model'] : '',
                ];
                // Same minimum as the form: something to build from.
                if ($out['type'] === 'start_build' && $out['business_name'] === '' && $out['google_url'] === '' && ! $links) {
                    $out['type'] = 'fill_build_form';
                }

                return $out;

            case 'open_questions':
                return $site && $site->status === 'needs_input' && $site->questions ? ['type' => 'open_questions', 'site_id' => $site->id] : null;

            case 'show_logs':
                return $site ? ['type' => 'show_logs', 'site_id' => $site->id] : null;
        }

        return null;
    }

    /** Plain words for the voice: no markdown symbols or long links. */
    private function forSpeech(string $text): string
    {
        $text = preg_replace('~https?://\S+~', 'the link', $text);
        $text = preg_replace('/[*_#`>]+/', '', (string) $text);
        $text = preg_replace('/^\s*-\s+/m', '', (string) $text);

        return trim((string) $text);
    }
}
