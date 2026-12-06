<?php

namespace App\Http\Controllers;

use App\Jobs\BuildSite;
use App\Models\Site;
use App\Models\SiteFile;
use App\Services\AiUnavailableException;
use App\Services\Gemini;
use App\Services\SiteWriter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;
use ZipArchive;

/** What the owner does with a built website: answer questions, edit, regenerate a section, publish. */
class SiteContentController extends Controller
{
    /**
     * Answer the build's questions, then rebuild with those answers.
     * Body: answers: { "<question id>": { "choice": <option index> | null, "other": "<typed value>" | null } }
     * choice null (and no "other") = "none of these" for the business question.
     */
    public function answer(Request $request, Site $site): JsonResponse
    {
        $this->authorizeOwner($request, $site);
        abort_unless($site->status === 'needs_input' && $site->questions, 409, 'There are no questions waiting for this website.');

        $data = $request->validate([
            'answers' => ['required', 'array'],
            'answers.*.choice' => ['nullable', 'integer', 'min:0'],
            'answers.*.other' => ['nullable', 'string', 'max:500'],
        ]);

        $saved = collect($site->answers ?? []);
        $errors = [];
        foreach ($site->questions as $q) {
            $id = $q['id'] ?? null;
            $a = $id ? ($data['answers'][$id] ?? null) : null;
            if (! $id || ! $a) {
                $errors["answers.{$id}"] = 'Please answer: '.($q['question'] ?? 'this question');

                continue;
            }
            $choice = $a['choice'] ?? null;
            $other = trim((string) ($a['other'] ?? ''));

            if (($q['kind'] ?? '') === 'pick_business') {
                if ($choice !== null && ! isset($q['choices'][$choice])) {
                    $errors["answers.{$id}"] = 'Please pick one of the businesses.';

                    continue;
                }
                $answer = ['kind' => 'pick_business', 'value' => $choice === null ? null : $q['choices'][$choice]];
            } else {
                $value = $other !== '' ? $other : ($choice !== null ? ($q['choices'][$choice] ?? null) : null);
                if ($value === null || $value === '') {
                    $errors["answers.{$id}"] = 'Please pick the correct '.str_replace('_', ' ', $q['field'] ?? 'value').' or type it.';

                    continue;
                }
                $answer = ['kind' => 'conflict', 'field' => $q['field'], 'value' => $value];
            }

            // One answer per question: replace an older answer to the same thing.
            $saved = $saved->reject(fn ($s) => ($s['kind'] ?? '') === $answer['kind'] && ($s['field'] ?? null) === ($answer['field'] ?? null))
                ->push([...$answer, 'answered_at' => now()->toIso8601String()]);
        }
        if ($errors) {
            throw ValidationException::withMessages($errors);
        }

        $site->update(['answers' => $saved->values()->all()]);
        SiteController::restart($site, 'Thanks! '.count($site->questions).' answer(s) saved. Rebuilding with your answers.');

        return response()->json(['site' => ['id' => $site->id, 'status' => $site->status]]);
    }

    /** Save the owner's edits to the website. */
    public function update(Request $request, Site $site): JsonResponse
    {
        $this->authorizeOwner($request, $site);
        $this->requireContent($site);

        $data = $request->validate(['content' => ['required', 'array']]);
        $content = SiteWriter::normalize($data['content']);

        // The gallery may only show this site's own photos.
        $own = $site->photos()->pluck('id')->all();
        $content['photos'] = array_values(array_intersect($content['photos'] ?? $own, $own));

        $site->update(['content' => $content]);
        $site->logs()->create(['level' => 'info', 'message' => 'You edited the website.', 'progress' => $site->progress]);

        return response()->json(['site' => SiteController::detail($site)]);
    }

    /** Write a fresh version of one section from the verified facts. */
    public function regenerate(Request $request, Site $site, string $section): JsonResponse
    {
        $this->authorizeOwner($request, $site);
        $this->requireContent($site);
        abort_unless(array_key_exists($section, SiteWriter::SECTIONS), 404);

        $facts = $site->facts()->get(['field', 'value'])->toArray();
        abort_if(! $facts, 409, 'There are no verified facts to write from. Rebuild the website first.');

        set_time_limit(300); // one AI call, with retries

        $removed = [];
        $notes = [];
        $ai = app(Gemini::class)->withModel($site->ai_model, function (string $from, string $to) use (&$notes) {
            $notes[] = Gemini::label($from).' was busy, so '.Gemini::label($to).' wrote this section.';
        });
        try {
            $new = (new SiteWriter($ai))->section($section, $facts, $site->content, function (string $msg) use (&$removed) {
                $removed[] = $msg;
            });
        } catch (AiUnavailableException $e) {
            return response()->json([
                'message' => 'The AI is unavailable right now, so the section was not changed. Please try again later.',
            ], 503);
        }

        $site->update(['content' => [...$site->content, $section => $new]]);
        $site->logs()->create(['level' => 'info', 'message' => "Regenerated the {$section} section with ".Gemini::label($ai->model()).'.', 'progress' => $site->progress]);
        foreach ([...$notes, ...$removed] as $msg) {
            $site->logs()->create(['level' => 'warn', 'message' => $msg, 'progress' => $site->progress]);
        }

        return response()->json(['site' => SiteController::detail($site), 'removed' => [...$notes, ...$removed]]);
    }

    /** Make the current version public at /s/{slug} (or update the public copy). */
    public function publish(Request $request, Site $site): JsonResponse
    {
        $this->authorizeOwner($request, $site);
        $this->requireContent($site);
        abort_if($site->status === 'needs_input', 409, 'Answer the open questions first: we never publish details we are unsure about.');
        abort_unless($site->status === 'done', 409, 'Only a finished website can be published.');

        $first = ! $site->published_at;
        $site->update([
            'slug' => $site->slug ?? $this->newSlug($site),
            'published_content' => $site->content,
            'published_at' => now(),
        ]);
        $site->logs()->create([
            'level' => 'success',
            'message' => ($first ? 'Published at /s/' : 'Updated the public website at /s/').$site->slug.'.',
            'progress' => $site->progress,
        ]);

        return response()->json(['site' => SiteController::detail($site)]);
    }

    /** Take the website offline (the address is kept for publishing again). */
    public function unpublish(Request $request, Site $site): JsonResponse
    {
        $this->authorizeOwner($request, $site);

        $site->update(['published_at' => null, 'published_content' => null]);
        $site->logs()->create(['level' => 'info', 'message' => 'Unpublished: the public link no longer works.', 'progress' => $site->progress]);

        return response()->json(['site' => SiteController::detail($site)]);
    }

    /**
     * The whole website as a ZIP: index.html (styles inside, no scripts) + photos/.
     * Opens straight from the folder, or upload it to any web host.
     */
    public function download(Request $request, Site $site): BinaryFileResponse
    {
        $this->authorizeOwner($request, $site);
        $this->requireContent($site);
        abort_if($site->status === 'needs_input', 409, 'Answer the open questions first: we never hand out details we are unsure about.');
        abort_unless($site->status === 'done', 409, 'Only a finished website can be downloaded.');

        $tmp = tempnam(sys_get_temp_dir(), 'site');
        $zip = new ZipArchive;
        abort_unless($zip->open($tmp, ZipArchive::OVERWRITE) === true, 500, 'Could not create the download.');

        // Photos shown on the site, renamed photo-1.jpg, photo-2.png... (no user file names in paths).
        $shown = $site->content['photos'] ?? null;
        $files = $site->photos()->get()->filter(fn (SiteFile $f) => $shown === null || in_array($f->id, $shown, true));
        $paths = [];
        foreach ($files->values() as $i => $file) {
            if (! Storage::disk('local')->exists($file->path)) {
                continue;
            }
            $ext = strtolower(pathinfo($file->original_name, PATHINFO_EXTENSION));
            $name = 'photos/photo-'.($i + 1).'.'.$ext;
            $zip->addFile(Storage::disk('local')->path($file->path), $name);
            $paths[] = $name;
        }

        $zip->addFromString('index.html', view('export.site', [
            'content' => $site->content,
            'businessName' => $site->business_name,
            'city' => $site->city,
            'photos' => $paths,
        ])->render());
        $zip->close();

        $site->logs()->create(['level' => 'info', 'message' => 'Downloaded the website as a ZIP.', 'progress' => $site->progress]);
        $filename = (Str::slug((string) $site->business_name) ?: 'website-'.$site->id).'-website.zip';

        return response()->download($tmp, $filename, ['Content-Type' => 'application/zip'])->deleteFileAfterSend();
    }

    /** An uploaded photo, for the owner's preview. */
    public function photo(Request $request, Site $site, SiteFile $file): StreamedResponse
    {
        $this->authorizeOwner($request, $site);
        abort_unless($site->photos()->whereKey($file->id)->exists(), 404);

        return self::streamPhoto($file);
    }

    /* ---------------------------------------------------------------- helpers */

    public static function streamPhoto(SiteFile $file): StreamedResponse
    {
        abort_unless(Storage::disk('local')->exists($file->path), 404);

        return Storage::disk('local')->response($file->path, $file->original_name, [
            'Cache-Control' => 'public, max-age=86400',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function newSlug(Site $site): string
    {
        $base = Str::slug(Str::limit(trim($site->business_name.' '.$site->city) ?: 'site', 60, '')) ?: 'site';
        do {
            $slug = $base.'-'.Str::lower(Str::random(5));
        } while (Site::where('slug', $slug)->exists());

        return $slug;
    }

    private function requireContent(Site $site): void
    {
        abort_if(in_array($site->status, ['queued', 'running'], true), 409, 'This website is being built right now. Try again when it finishes.');
        abort_unless(is_array($site->content), 409, 'This website has not been written yet.');
    }

    private function authorizeOwner(Request $request, Site $site): void
    {
        abort_if($site->user_id !== $request->user()->id, 404);
    }
}
