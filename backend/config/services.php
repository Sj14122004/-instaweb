<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'gemini' => [
        'key' => env('GEMINI_API_KEY'),
        // Default model, and the fallback when the chosen model is busy or out of quota.
        'model' => env('GEMINI_MODEL', 'gemini-2.5-flash'),

        // Models the owner can pick on the build form. All support JSON output and Google Search.
        // (Pro models are left out: the free API key has no quota for them.)
        'models' => [
            'gemini-2.5-flash' => ['label' => 'Gemini 2.5 Flash', 'note' => 'Balanced and reliable. Recommended.'],
            'gemini-3.5-flash' => ['label' => 'Gemini 3.5 Flash', 'note' => 'Newest and smartest. Can be busy at peak times.'],
            'gemini-3.5-flash-lite' => ['label' => 'Gemini 3.5 Flash-Lite', 'note' => 'Fast, newer generation.'],
            'gemini-3.1-flash-lite' => ['label' => 'Gemini 3.1 Flash-Lite', 'note' => 'Fastest and lightest.'],
        ],

        // ---- AI assistant: voice mode ----
        // Speech to text (what the owner says into the microphone).
        'transcribe_model' => env('GEMINI_TRANSCRIBE_MODEL', 'gemini-3.5-flash-lite'),

        // Text to speech models (all tested on the free key). The first one is the default.
        'tts_models' => [
            'gemini-3.8-flash-lite-tts' => 'Gemini 3.8 Flash-Lite TTS (fastest)',
            'gemini-3.8-flash-tts' => 'Gemini 3.8 Flash TTS (most natural)',
            'gemini-3.1-flash-tts-preview' => 'Gemini 3.1 Flash TTS',
            'gemini-2.5-flash-preview-tts' => 'Gemini 2.5 Flash TTS',
        ],

        // Prebuilt Gemini voices. The first one is the default.
        'voices' => [
            'Kore' => 'Kore (firm, clear)',
            'Puck' => 'Puck (upbeat)',
            'Zephyr' => 'Zephyr (bright)',
            'Charon' => 'Charon (calm, informative)',
            'Aoede' => 'Aoede (breezy)',
            'Sulafat' => 'Sulafat (warm)',
        ],
    ],

    'turnstile' => [
        'secret_key' => env('TURNSTILE_SECRET_KEY'),
        // Hostnames a token may come from, comma-separated. Never include localhost in production.
        'hostnames' => array_values(array_filter(array_map('trim', explode(',', (string) env('TURNSTILE_HOSTNAMES', ''))))),
    ],

];
