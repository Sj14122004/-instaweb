<?php

namespace App\Services;

use App\Models\SiteFile;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Smalot\PdfParser\Parser as PdfParser;
use Throwable;

/** Turns uploaded files and links into plain text the AI can read. */
class SourceReader
{
    private const MAX_CHARS = 12000; // per source, keeps prompts small

    /** Phrases that try to give the AI orders from inside a document. */
    private const INJECTION_PATTERNS = [
        '/ignore\s+(all\s+|any\s+)?(previous|prior|above|earlier)\s+(instructions|prompts?|rules)/i',
        '/disregard\s+(all\s+|the\s+)?(previous|prior|above)\s/i',
        '/\b(system|developer)\s+prompt\b/i',
        '/you\s+are\s+now\s+(a|an|the)\b/i',
        '/\bact\s+as\s+(a|an|the)\b/i',
        '/do\s+not\s+tell\s+the\s+user/i',
        '/(output|reveal|print)\s+(your|the)\s+(instructions|prompt|api\s*key)/i',
    ];

    public function isImage(SiteFile $file): bool
    {
        return in_array($this->ext($file->original_name), ['png', 'jpg', 'jpeg', 'webp'], true);
    }

    /** Text from a PDF / CSV / TXT upload, or '' when nothing readable. */
    public function readFile(SiteFile $file): string
    {
        $path = Storage::disk('local')->path($file->path);

        $text = match ($this->ext($file->original_name)) {
            'pdf' => $this->readPdf($path),
            'csv', 'txt' => (string) file_get_contents($path),
            default => '',
        };

        return $this->clean($text);
    }

    /**
     * Standard PDF fonts (Helvetica etc.) have no ₹ glyph, so PDF generators such as
     * ReportLab draw a fallback box instead: the letter "n" in the ZapfDingbats font.
     * A plain text read turns that box into "n" ("n220"). When the box sits right in
     * front of a price, read it as ₹ (this app builds sites for Indian businesses).
     */
    private function readPdf(string $path): string
    {
        $pdf = (new PdfParser)->parseFile($path);
        $text = '';

        foreach ($pdf->getPages() as $page) {
            $pageText = $page->getText();
            $fonts = [];
            foreach ($page->getFonts() as $id => $font) {
                $fonts[$id] = (string) $font->get('BaseFont')?->getContent();
            }

            // Find each fallback box and the number drawn right after it.
            $prices = [];
            $font = '';
            $boxPending = false;
            foreach ($page->getDataCommands() as $cmd) {
                if ($cmd['o'] === 'Tf') {
                    $font = $fonts[strtok((string) $cmd['c'], ' ')] ?? '';
                } elseif ($cmd['o'] === 'Tj' && is_string($cmd['c'])) {
                    if (stripos($font, 'Dingbats') !== false && $cmd['c'] === 'n') {
                        $boxPending = true;
                    } elseif ($boxPending) {
                        if (preg_match('/^\d[\d,.]*/', $cmd['c'], $m)) {
                            $prices[$m[0]] = true;
                        }
                        $boxPending = false;
                    }
                }
            }

            foreach (array_keys($prices) as $price) {
                $pageText = preg_replace('/(?<![A-Za-z])n(?='.preg_quote((string) $price, '/').'(?!\d))/', '₹', $pageText);
            }
            $text .= $pageText."\n";
        }

        return $text;
    }

    /**
     * Fetch a public web page.
     *
     * @return array{ok: bool, text: string, reason: string}
     */
    public function fetchUrl(string $url): array
    {
        $url = preg_match('~^https?://~i', $url) ? $url : "https://{$url}";

        if (! $this->isPublicUrl($url)) {
            return ['ok' => false, 'text' => '', 'reason' => 'not a public web address'];
        }

        try {
            $res = Http::withHeaders([
                'User-Agent' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36',
                'Accept-Language' => 'en-IN,en;q=0.9',
            ])->timeout(15)->withOptions(['allow_redirects' => [
                'max' => 5,
                'track_redirects' => true,
                // Check every redirect too, so a link can't bounce us into the internal network.
                'on_redirect' => function ($request, $response, $uri) {
                    if (! $this->isPublicUrl((string) $uri)) {
                        throw new \RuntimeException('Redirect to a non-public address blocked.');
                    }
                },
            ]])->get($url);
        } catch (ConnectionException) {
            return ['ok' => false, 'text' => '', 'reason' => 'the site did not respond'];
        } catch (Throwable) {
            return ['ok' => false, 'text' => '', 'reason' => 'it redirected to an address we do not read'];
        }

        // 999 = LinkedIn's "no bots" code
        if (in_array($res->status(), [401, 403, 429, 999], true)) {
            return ['ok' => false, 'text' => '', 'reason' => "it blocked automated reading (HTTP {$res->status()})"];
        }
        if ($res->failed()) {
            return ['ok' => false, 'text' => '', 'reason' => "it returned HTTP {$res->status()}"];
        }

        $finalUrl = strtolower(collect($res->handlerStats())->get('url', $url));
        if (preg_match('~/(login|signin|accounts/login|checkpoint)|consent\.google|accounts\.google~', $finalUrl)) {
            return ['ok' => false, 'text' => '', 'reason' => 'it requires a login to view'];
        }

        $text = $this->htmlToText($res->body());
        if (mb_strlen($text) < 150) {
            return ['ok' => false, 'text' => '', 'reason' => 'it returned almost no readable content (likely blocks scraping)'];
        }

        return ['ok' => true, 'text' => $text, 'reason' => ''];
    }

    /** Lines in a source that look like hidden instructions to the AI. */
    public function findInjections(string $text): array
    {
        $hits = [];
        foreach (self::INJECTION_PATTERNS as $re) {
            if (preg_match_all($re, $text, $m, PREG_OFFSET_CAPTURE)) {
                foreach ($m[0] as [$match, $offset]) {
                    $hits[] = trim(mb_substr($text, max(0, $offset - 30), mb_strlen($match) + 60));
                }
            }
        }

        return array_values(array_unique($hits));
    }

    public function platform(string $url): string
    {
        $u = strtolower($url);

        return match (true) {
            str_contains($u, 'instagram.') => 'Instagram',
            str_contains($u, 'facebook.') || str_contains($u, 'fb.com') => 'Facebook',
            str_contains($u, 'linkedin.') => 'LinkedIn',
            str_contains($u, 'youtube.') || str_contains($u, 'youtu.be') => 'YouTube',
            str_contains($u, 'x.com') || str_contains($u, 'twitter.') => 'X',
            str_contains($u, 'google.') || str_contains($u, 'goo.gl') || str_contains($u, 'g.page') => 'Google',
            default => 'Website',
        };
    }

    /** Title, meta tags, structured data (JSON-LD) and visible text of a page. */
    private function htmlToText(string $html): string
    {
        $parts = [];
        if (preg_match('~<title[^>]*>(.*?)</title>~is', $html, $m)) {
            $parts[] = 'Title: '.html_entity_decode(trim($m[1]));
        }
        if (preg_match_all('~<meta[^>]+(?:name|property)=["\'](description|og:title|og:description|og:site_name)["\'][^>]*content=["\']([^"\']*)["\']~i', $html, $m, PREG_SET_ORDER)) {
            foreach ($m as $meta) {
                $parts[] = "{$meta[1]}: ".html_entity_decode($meta[2]);
            }
        }
        // Businesses often publish address/phone/hours as schema.org JSON-LD.
        if (preg_match_all('~<script[^>]+application/ld\+json[^>]*>(.*?)</script>~is', $html, $m)) {
            foreach ($m[1] as $json) {
                $parts[] = 'Structured data: '.mb_substr(trim($json), 0, 3000);
            }
        }
        $body = preg_replace('~<(script|style|noscript|svg)[^>]*>.*?</\1>~is', ' ', $html);
        $parts[] = 'Page text: '.html_entity_decode(strip_tags($body));

        return $this->clean(implode("\n", $parts));
    }

    /** Only fetch http(s) addresses that resolve to public IPs (no localhost / internal network). */
    private function isPublicUrl(string $url): bool
    {
        $parts = parse_url($url);
        if (! in_array($parts['scheme'] ?? '', ['http', 'https'], true) || empty($parts['host'])) {
            return false;
        }
        $ips = gethostbynamel($parts['host']) ?: [];
        if (! $ips) {
            return false;
        }
        foreach ($ips as $ip) {
            if (! filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
                return false;
            }
        }

        return true;
    }

    private function clean(string $text): string
    {
        $text = preg_replace('/[ \t]+/', ' ', $text);
        $text = preg_replace('/\n\s*\n+/', "\n", (string) $text);

        return mb_substr(trim((string) $text), 0, self::MAX_CHARS);
    }

    private function ext(string $name): string
    {
        return strtolower(pathinfo($name, PATHINFO_EXTENSION));
    }

    /** Safe wrapper for reading files: never lets one bad file stop the build. */
    public function tryReadFile(SiteFile $file): array
    {
        try {
            return ['ok' => true, 'text' => $this->readFile($file), 'reason' => ''];
        } catch (Throwable $e) {
            return ['ok' => false, 'text' => '', 'reason' => 'the file could not be opened (it may be damaged or password-protected)'];
        }
    }
}
