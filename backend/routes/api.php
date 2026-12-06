<?php

use App\Http\Controllers\AssistantController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\PublicSiteController;
use App\Http\Controllers\SiteContentController;
use App\Http\Controllers\SettingsController;
use App\Http\Controllers\SiteController;
use App\Http\Controllers\SupportController;
use Illuminate\Support\Facades\Route;

// 'web' middleware gives these routes sessions + cookies, needed for "Remember me".
Route::middleware('web')->group(function () {
    Route::post('/signup', [AuthController::class, 'signup']);
    Route::post('/login', [AuthController::class, 'login']);
    Route::get('/me', [AuthController::class, 'me']);
    Route::post('/logout', [AuthController::class, 'logout']);

    // Website builds (logged-in users only)
    Route::middleware('auth')->group(function () {
        // Settings
        Route::put('/me', [SettingsController::class, 'profile']);
        Route::put('/me/password', [SettingsController::class, 'password'])->middleware('throttle:6,1');
        Route::put('/me/settings', [SettingsController::class, 'preferences']);
        Route::delete('/me', [SettingsController::class, 'destroy'])->middleware('throttle:6,1');

        // AI models for the build form
        Route::get('/ai-models', [SiteController::class, 'models']);

        // AI assistant (chat bubble): text + voice
        Route::get('/assistant/voices', [AssistantController::class, 'voices']);
        Route::post('/assistant/chat', [AssistantController::class, 'chat'])->middleware('throttle:30,1');
        Route::post('/assistant/transcribe', [AssistantController::class, 'transcribe'])->middleware('throttle:20,1');
        Route::post('/assistant/speak', [AssistantController::class, 'speak'])->middleware('throttle:30,1');

        // Help & support
        Route::get('/support', [SupportController::class, 'index']);
        Route::post('/support', [SupportController::class, 'store'])->middleware('throttle:10,1');

        Route::get('/sites', [SiteController::class, 'index']);
        Route::post('/sites', [SiteController::class, 'store']);
        Route::delete('/sites/{site}', [SiteController::class, 'destroy']);
        Route::get('/sites/{site}', [SiteController::class, 'show']);
        Route::get('/sites/{site}/logs', [SiteController::class, 'logs']);
        Route::get('/sites/{site}/inputs', [SiteController::class, 'inputs']);
        Route::post('/sites/{site}/rebuild', [SiteController::class, 'rebuild']);

        // After the build: answer questions, edit, regenerate one section, publish
        Route::post('/sites/{site}/answers', [SiteContentController::class, 'answer']);
        Route::put('/sites/{site}/content', [SiteContentController::class, 'update']);
        Route::post('/sites/{site}/sections/{section}/regenerate', [SiteContentController::class, 'regenerate'])
            ->whereIn('section', ['hero', 'about', 'services', 'contact', 'seo'])
            ->middleware('throttle:20,1');
        Route::post('/sites/{site}/publish', [SiteContentController::class, 'publish']);
        Route::delete('/sites/{site}/publish', [SiteContentController::class, 'unpublish']);
        Route::get('/sites/{site}/photos/{file}', [SiteContentController::class, 'photo']);
        Route::get('/sites/{site}/download', [SiteContentController::class, 'download']);
    });
});

// Published websites: public, no login.
Route::get('/public/sites/{slug}', [PublicSiteController::class, 'show'])->where('slug', '[a-z0-9-]+');
Route::get('/public/sites/{slug}/photos/{file}', [PublicSiteController::class, 'photo'])->where('slug', '[a-z0-9-]+');
