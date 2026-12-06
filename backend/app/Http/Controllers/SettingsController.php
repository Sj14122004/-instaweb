<?php

namespace App\Http\Controllers;

use App\Models\Site;
use App\Services\Gemini;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** The logged-in user's account: profile, password, preferences, deleting the account. */
class SettingsController extends Controller
{
    /** Every preference and its default. */
    public const DEFAULTS = [
        'default_city' => '',          // pre-fills the city on the build form
        'intro_animations' => true,    // play the start animations (builder, website page)
        'open_when_ready' => true,     // open the website automatically when a build finishes
        'default_ai_model' => '',      // AI model pre-selected on the build form ('' = the app default)
    ];

    public function profile(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->id)],
            'current_password' => ['nullable', 'string'],
        ]);

        // Changing the login email needs the password, so a borrowed session can't take over the account.
        if (strcasecmp($data['email'], $user->email) !== 0) {
            $this->checkPassword($user, $data['current_password'] ?? null);
        }

        $user->update(['name' => trim($data['name']), 'email' => strtolower(trim($data['email']))]);

        return response()->json(['user' => $user]);
    }

    public function password(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'string', 'min:8', 'confirmed', 'different:current_password'],
        ], [
            'password.different' => 'The new password must be different from the current one.',
        ]);

        $this->checkPassword($user, $data['current_password']);
        $user->update(['password' => $data['password']]); // hashed by the model cast

        // A new password also ends "Remember me" on other devices.
        $user->setRememberToken(null);
        $user->save();

        return response()->json(['message' => 'Password changed.']);
    }

    public function preferences(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'default_city' => ['sometimes', 'nullable', 'string', 'max:255'],
            'intro_animations' => ['sometimes', 'boolean'],
            'open_when_ready' => ['sometimes', 'boolean'],
            'default_ai_model' => ['sometimes', 'nullable', 'string', Rule::in(['', ...array_keys(Gemini::models())])],
        ]);
        if (array_key_exists('default_ai_model', $data)) {
            $data['default_ai_model'] = (string) $data['default_ai_model'];
        }
        if (array_key_exists('default_city', $data)) {
            $data['default_city'] = trim((string) $data['default_city']);
        }

        $user->update(['settings' => [...$user->preferences(), ...$data]]);

        return response()->json(['user' => $user]);
    }

    /** Delete the account, every website (files included) and support request. */
    public function destroy(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate(['current_password' => ['required', 'string']]);
        $this->checkPassword($user, $data['current_password']);

        abort_if(
            Site::where('user_id', $user->id)->where('status', 'running')->exists(),
            409,
            'A website is being built right now. Try again when it finishes.',
        );

        foreach (Site::where('user_id', $user->id)->pluck('id') as $siteId) {
            Storage::disk('local')->deleteDirectory("sites/{$siteId}");
        }

        Auth::logout();
        $user->delete(); // websites, facts, logs and support requests go with it (ON DELETE CASCADE)
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json(['message' => 'Your account has been deleted.']);
    }

    private function checkPassword($user, ?string $password): void
    {
        if (! $password || ! Hash::check($password, $user->password)) {
            throw ValidationException::withMessages(['current_password' => 'Your current password is not correct.']);
        }
    }
}
