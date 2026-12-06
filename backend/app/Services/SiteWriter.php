<?php

namespace App\Services;

/**
 * Writes website copy from verified facts (whole site or one section) and keeps it honest:
 * contact details the AI writes must appear in a fact, or they are removed.
 */
class SiteWriter
{
    /** Sections the owner can regenerate one at a time, with the JSON shape each one has. */
    public const SECTIONS = [
        'hero' => '{"headline":"","subheadline":""}',
        'about' => '{"text":""}',
        'services' => '[{"name":"","price":null,"description":null}]',
        'contact' => '{"phone":null,"email":null,"address":null,"opening_hours":null}',
        'seo' => '{"title":"","description":""}',
    ];

    private const RULES = "You write website copy for a local business using ONLY the VERIFIED FACTS.\n"
        ."Never add facts: no invented phone numbers, addresses, prices, hours, years, awards, reviews or claims.\n"
        ."If something is not in the facts, use null (or an empty list). Friendly wording is fine, but every specific detail must come from the facts.\n"
        .'Write in the same language as the facts.';

    public function __construct(private Gemini $ai) {}

    /**
     * The whole website.
     *
     * @param  array<int, array{field: string, value: string}>  $facts
     * @param  callable(string): void  $warn  called for each detail removed by the honesty check
     */
    public function write(array $facts, callable $warn): array
    {
        $shape = '{'.implode(',', array_map(fn ($k, $v) => "\"{$k}\":{$v}", array_keys(self::SECTIONS), self::SECTIONS)).'}';

        $content = $this->ai->json(self::RULES, $this->factBlock($facts)."\n\nReply with JSON: {$shape}");

        return $this->removeUnbackedContact(self::normalize($content), $facts, $warn);
    }

    /**
     * A fresh version of one section; the rest of the site is untouched.
     *
     * @param  array<string, mixed>  $current  the site's current content
     */
    public function section(string $section, array $facts, array $current, callable $warn): mixed
    {
        $now = json_encode($current[$section] ?? null, JSON_UNESCAPED_UNICODE);

        $result = $this->ai->json(
            self::RULES."\nYou are rewriting ONE section of an existing website. Write a fresh version that reads differently from the current one, still using only the facts.",
            $this->factBlock($facts)."\n\nCURRENT \"{$section}\" SECTION:\n{$now}\n\n"
            ."Reply with JSON: {\"{$section}\":".self::SECTIONS[$section].'}',
        );

        $content = self::normalize([...$current, $section => $result[$section] ?? null]);
        $content = $this->removeUnbackedContact($content, $facts, $warn);

        return $content[$section];
    }

    /**
     * The one shape a website's content may have. Used for AI output and for the owner's edits,
     * so nothing unexpected (or oversized) is ever stored or rendered.
     */
    public static function normalize(array $c): array
    {
        $text = function (mixed $v, int $max): ?string {
            if (! is_scalar($v)) {
                return null;
            }
            $v = trim((string) $v);

            return $v === '' ? null : mb_substr($v, 0, $max);
        };
        $get = fn (string $section, string $key) => is_array($c[$section] ?? null) ? ($c[$section][$key] ?? null) : null;

        $services = [];
        foreach (array_slice(is_array($c['services'] ?? null) ? $c['services'] : [], 0, 60) as $s) {
            if (is_array($s) && ($name = $text($s['name'] ?? null, 200))) {
                $services[] = [
                    'name' => $name,
                    'price' => $text($s['price'] ?? null, 60),
                    'description' => $text($s['description'] ?? null, 1000),
                ];
            }
        }

        $out = [
            'hero' => ['headline' => $text($get('hero', 'headline'), 200), 'subheadline' => $text($get('hero', 'subheadline'), 400)],
            'about' => ['text' => $text($get('about', 'text'), 5000)],
            'services' => $services,
            'contact' => [
                'phone' => $text($get('contact', 'phone'), 60),
                'email' => $text($get('contact', 'email'), 200),
                'address' => $text($get('contact', 'address'), 500),
                'opening_hours' => $text($get('contact', 'opening_hours'), 500),
            ],
            'seo' => ['title' => $text($get('seo', 'title'), 200), 'description' => $text($get('seo', 'description'), 400)],
        ];

        // Which uploaded photos the gallery shows (ids of the site's image files). Missing = not chosen yet.
        if (array_key_exists('photos', $c)) {
            $out['photos'] = array_values(array_unique(array_filter(
                array_map('intval', is_array($c['photos']) ? $c['photos'] : []),
                fn ($id) => $id > 0,
            )));
        }

        return $out;
    }

    /** Golden rule check: contact details on the site must exist in a verified fact. */
    public function removeUnbackedContact(array $content, array $facts, callable $warn): array
    {
        $haystack = mb_strtolower(implode(' | ', array_column($facts, 'value')));
        $digits = preg_replace('/\D/', '', $haystack);

        foreach (['phone', 'email', 'address'] as $field) {
            $value = $content['contact'][$field] ?? null;
            if (! is_string($value) || trim($value) === '') {
                continue;
            }
            $valueDigits = preg_replace('/\D/', '', $value);
            $backed = $field === 'phone'
                ? $valueDigits !== '' && str_contains($digits, substr($valueDigits, -10))
                : str_contains($haystack, mb_strtolower(trim($value)));

            if (! $backed) {
                $content['contact'][$field] = null;
                $warn("Removed a {$field} the AI wrote that is not in your sources (\"{$value}\").");
            }
        }

        return $content;
    }

    private function factBlock(array $facts): string
    {
        return "VERIFIED FACTS:\n".implode("\n", array_map(fn ($f) => "- {$f['field']}: {$f['value']}", $facts));
    }
}
