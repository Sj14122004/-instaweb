<?php

namespace App\Http\Controllers;

use App\Models\Site;
use App\Models\SiteFile;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Published websites, open to anyone with the link. Serves only the published copy. */
class PublicSiteController extends Controller
{
    public function show(string $slug): JsonResponse
    {
        $site = $this->published($slug);
        $content = $site->published_content;
        $photoIds = $content['photos'] ?? [];

        return response()->json(['site' => [
            'business_name' => $site->business_name,
            'city' => $site->city,
            'content' => $content,
            'photos' => $site->photos()->whereIn('id', $photoIds)->get()
                ->map(fn (SiteFile $f) => ['id' => $f->id, 'name' => $f->original_name, 'url' => "/api/public/sites/{$slug}/photos/{$f->id}"])
                ->values(),
            'published_at' => $site->published_at?->toIso8601String(),
        ]]);
    }

    public function photo(string $slug, SiteFile $file): StreamedResponse
    {
        $site = $this->published($slug);
        abort_unless(in_array($file->id, $site->published_content['photos'] ?? [], true), 404);
        abort_unless($site->photos()->whereKey($file->id)->exists(), 404);

        return SiteContentController::streamPhoto($file);
    }

    private function published(string $slug): Site
    {
        $site = Site::where('slug', $slug)->whereNotNull('published_at')->first();
        abort_unless($site && is_array($site->published_content), 404, 'This website is not published.');

        return $site;
    }
}
