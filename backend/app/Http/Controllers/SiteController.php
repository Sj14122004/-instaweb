<?php

namespace App\Http\Controllers;

use App\Jobs\BuildSite;
use App\Models\Site;
use App\Services\Gemini;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class SiteController extends Controller
{
    private const MAX_FILES = 10;

    /** Waiting longer than this without the worker picking it up = worker probably offline. */
    private const QUEUED_STALE_SECONDS = 60;

    /** A running build always updates within this time (job timeout is 600s). */
    private const RUNNING_STALE_SECONDS = 720;

    /** The AI models the owner can choose from on the build form. */
    public function models(): JsonResponse
    {
        return response()->json([
            'models' => collect(Gemini::models())->map(fn ($m, $id) => ['id' => $id, ...$m])->values(),
            'default' => Gemini::defaultModel(),
        ]);
    }

    /** The owner's builds, newest first (dashboard). */
    public function index(Request $request): JsonResponse
    {
        $sites = Site::where('user_id', $request->user()->id)
            ->withCount('files')
            ->latest('id')
            ->get();

        return response()->json([
            'sites' => $sites->map(fn (Site $s) => [...self::summary($s), 'city' => $s->city, 'files_count' => $s->files_count]),
        ]);
    }

    /** Delete a build, its files, facts and logs. */
    public function destroy(Request $request, Site $site): JsonResponse
    {
        $this->authorizeOwner($request, $site);
        abort_if($site->status === 'running', 409, 'This website is being built right now. Try again when it finishes.');

        Storage::disk('local')->deleteDirectory("sites/{$site->id}");
        $site->delete(); // files, facts and logs are removed by ON DELETE CASCADE

        return response()->json(['message' => 'Deleted.']);
    }

    /** Save the owner's inputs and start the build in the background. */
    public function store(Request $request): JsonResponse
    {
        $data = $this->validateInputs($request);
        $links = $this->cleanLinks($data);
        $files = $request->file('files', []);

        $this->requireSomething($data, $links, count($files));

        $site = Site::create([
            'user_id' => $request->user()->id,
            ...$this->fields($data, $links),
            'status' => 'queued',
            'progress' => 0,
            'current_step' => 'Waiting to start',
        ]);

        $this->storeFiles($site, $files);
        $this->queue($site, 'Inputs saved ('.count($files).' file(s), '.count($links).' link(s)). Build queued.');

        return response()->json(['site' => self::summary($site)], 201);
    }

    /** The saved inputs, to re-open the form (e.g. after a failed build). */
    public function inputs(Request $request, Site $site): JsonResponse
    {
        $this->authorizeOwner($request, $site);

        return response()->json(['site' => [
            ...$site->only(['id', 'business_name', 'city', 'google_url', 'social_links', 'ai_model']),
            ...self::summary($site),
            'files' => $site->files()->orderBy('id')->get(['id', 'original_name', 'size']),
        ]]);
    }

    /** Update the saved inputs (keep / remove / add files) and build again. */
    public function rebuild(Request $request, Site $site): JsonResponse
    {
        $this->authorizeOwner($request, $site);
        abort_if(in_array($site->status, ['queued', 'running'], true), 409, 'This website is already being built.');

        $data = $this->validateInputs($request, [
            'remove_files' => ['nullable', 'array'],
            'remove_files.*' => ['integer'],
        ]);
        $links = $this->cleanLinks($data);
        $newFiles = $request->file('files', []);

        $removeIds = $data['remove_files'] ?? [];
        $keptCount = $site->files()->whereNotIn('id', $removeIds)->count();
        if ($keptCount + count($newFiles) > self::MAX_FILES) {
            throw ValidationException::withMessages(['files' => 'You can have up to '.self::MAX_FILES.' files in total.']);
        }
        $this->requireSomething($data, $links, $keptCount + count($newFiles));

        foreach ($site->files()->whereIn('id', $removeIds)->get() as $file) {
            Storage::disk('local')->delete($file->path);
            $file->delete();
        }

        // A different name or city may be a different business: ask again which listing is theirs.
        $fields = $this->fields($data, $links);
        $answers = $site->answers ?? [];
        if ($fields['business_name'] !== $site->business_name || $fields['city'] !== $site->city) {
            $answers = array_values(array_filter($answers, fn ($a) => ($a['kind'] ?? '') !== 'pick_business'));
        }
        $site->update([...$fields, 'answers' => $answers ?: null]);

        $this->storeFiles($site, $newFiles);
        self::restart($site, 'Inputs updated ('.($keptCount + count($newFiles)).' file(s), '.count($links).' link(s)). Rebuild queued.');

        return response()->json(['site' => self::summary($site)]);
    }

    /** Progress for the build screen (polled every second). */
    public function show(Request $request, Site $site): JsonResponse
    {
        $this->authorizeOwner($request, $site);

        return response()->json(['site' => self::detail($site)]);
    }

    public function logs(Request $request, Site $site): JsonResponse
    {
        $this->authorizeOwner($request, $site);

        return response()->json([
            'logs' => $site->logs()->orderBy('id')->get(['id', 'level', 'message', 'progress', 'created_at']),
        ]);
    }

    /* ---------------------------------------------------------------- helpers */

    private function validateInputs(Request $request, array $extra = []): array
    {
        return $request->validate([
            'business_name' => ['nullable', 'string', 'max:255'],
            'city' => ['nullable', 'string', 'max:255'],
            'google_url' => ['nullable', 'string', 'max:2048'],
            'social_links' => ['nullable', 'array', 'max:8'],
            'social_links.*' => ['nullable', 'string', 'max:2048'],
            'files' => ['nullable', 'array', 'max:'.self::MAX_FILES],
            'files.*' => ['file', 'max:10240', 'mimes:pdf,png,jpg,jpeg,webp,csv,txt'],
            'ai_model' => ['nullable', 'string', Rule::in(array_keys(Gemini::models()))],
            ...$extra,
        ]);
    }

    private function cleanLinks(array $data): array
    {
        return array_values(array_filter(array_map('trim', $data['social_links'] ?? [])));
    }

    private function fields(array $data, array $links): array
    {
        return [
            'business_name' => $data['business_name'] ?? null,
            'city' => $data['city'] ?? null,
            'google_url' => $data['google_url'] ?? null,
            'social_links' => $links,
            'ai_model' => $data['ai_model'] ?? null,
        ];
    }

    private function requireSomething(array $data, array $links, int $fileCount): void
    {
        if (blank($data['business_name'] ?? null) && blank($data['google_url'] ?? null) && ! $links && $fileCount === 0) {
            throw ValidationException::withMessages([
                'business_name' => 'Share at least one thing: a business name, a link, or a file.',
            ]);
        }
    }

    private function storeFiles(Site $site, array $files): void
    {
        foreach ($files as $file) {
            $site->files()->create([
                'original_name' => $file->getClientOriginalName(),
                'path' => $file->store("sites/{$site->id}", 'local'),
                'mime' => $file->getMimeType(),
                'size' => $file->getSize(),
            ]);
        }
    }

    private function queue(Site $site, string $message): void
    {
        $site->logs()->create(['level' => 'info', 'message' => $message, 'progress' => 0]);
        BuildSite::dispatch($site->id);
    }

    /**
     * Build again from the saved inputs (and the owner's answers). Old results and logs belong to the
     * previous attempt. The published copy stays online until the owner publishes the new version.
     */
    public static function restart(Site $site, string $message): void
    {
        $site->logs()->delete();
        $site->facts()->delete();
        $site->update([
            'status' => 'queued',
            'progress' => 0,
            'current_step' => 'Waiting to start',
            'questions' => null,
            'content' => null,
            'error' => null,
        ]);
        $site->logs()->create(['level' => 'info', 'message' => $message, 'progress' => 0]);
        BuildSite::dispatch($site->id);
    }

    /** Everything the website page needs: content, photos, questions and publish state. */
    public static function detail(Site $site): array
    {
        $photos = $site->photos()->get();
        $content = $site->content;
        if (is_array($content) && ! array_key_exists('photos', $content)) {
            $content['photos'] = $photos->pluck('id')->all(); // built before galleries existed: show all
        }

        return [
            ...self::summary($site),
            'city' => $site->city,
            'content' => $content, // the generated website (null until written)
            'photos' => $photos->map(fn ($f) => ['id' => $f->id, 'name' => $f->original_name, 'url' => "/api/sites/{$site->id}/photos/{$f->id}"])->values(),
            'published_at' => $site->published_at?->toIso8601String(),
            // Edited or regenerated since publishing: the public page shows the older copy.
            'unpublished_changes' => $site->published_at !== null && $content != $site->published_content,
        ];
    }

    public static function summary(Site $site): array
    {
        $idle = $site->updated_at ? (int) $site->updated_at->diffInSeconds(now(), true) : 0;

        return [
            ...$site->only(['id', 'business_name', 'status', 'progress', 'current_step', 'error', 'slug']),
            // Options only: the stored "choices" (full web listings) stay on the server.
            'questions' => $site->questions ? array_map(fn ($q) => array_intersect_key($q, array_flip(['id', 'kind', 'field', 'question', 'options', 'none_label', 'allow_other'])), $site->questions) : null,
            'has_content' => is_array($site->content),
            'ai_model' => $site->ai_model ?: Gemini::defaultModel(),
            'ai_model_label' => Gemini::label($site->ai_model),
            'published' => $site->published_at !== null,
            'updated_at' => $site->updated_at?->toIso8601String(),
            // Stuck: queued but never picked up, or running with no progress for too long.
            'stale' => ($site->status === 'queued' && $idle > self::QUEUED_STALE_SECONDS)
                || ($site->status === 'running' && $idle > self::RUNNING_STALE_SECONDS),
        ];
    }

    private function authorizeOwner(Request $request, Site $site): void
    {
        abort_if($site->user_id !== $request->user()->id, 404);
    }
}
