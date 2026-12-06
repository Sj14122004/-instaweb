<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function signup(Request $request): JsonResponse
    {
        $this->verifyHuman($request, 'signup');

        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        // The model's 'hashed' cast stores the password as a bcrypt hash.
        $user = User::create($data);

        // Log the new user in straight away.
        Auth::login($user);
        $request->session()->regenerate();

        return response()->json(['user' => $user], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $this->verifyHuman($request, 'login');

        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
            'remember' => ['sometimes', 'boolean'],
        ]);

        $user = User::where('email', $data['email'])->first();

        if (! $user || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages([
                'email' => 'Invalid email or password.',
            ]);
        }

        // With "Remember me", Laravel also sets a long-lived cookie backed by users.remember_token.
        Auth::login($user, $request->boolean('remember'));
        $request->session()->regenerate();

        return response()->json(['user' => $user]);
    }

    /** The logged-in user (from the session or the remember-me cookie), or 401. */
    public function me(): JsonResponse
    {
        $user = Auth::user();

        return $user
            ? response()->json(['user' => $user])
            : response()->json(['message' => 'Not logged in.'], 401);
    }

    /** End the session and forget the "Remember me" cookie. */
    public function logout(Request $request): JsonResponse
    {
        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json(['message' => 'Logged out.']);
    }

    /**
     * Ask Cloudflare whether the Turnstile token from the browser is valid.
     * Tokens are single-use, so the frontend must get a fresh one after each attempt.
     */
    private function verifyHuman(Request $request, string $action): void
    {
        $request->validate(
            ['turnstile_token' => ['required', 'string', 'max:2048']],
            ['turnstile_token.required' => 'Please confirm you are human.'],
        );

        // Only tokens issued on our own pages count (TURNSTILE_HOSTNAMES in .env).
        $hostnames = config('services.turnstile.hostnames');
        if ($hostnames === []) {
            abort(403, 'Human verification is not set up on the server (TURNSTILE_HOSTNAMES is empty).');
        }

        try {
            $response = Http::asForm()
                ->timeout(10)
                ->post('https://challenges.cloudflare.com/turnstile/v0/siteverify', [
                    'secret' => config('services.turnstile.secret_key'),
                    'response' => $request->input('turnstile_token'),
                    'remoteip' => $request->ip(),
                ]);
            $result = $response->ok() ? $response->json() : null;
        } catch (ConnectionException) {
            $result = null;
        }

        if (! is_array($result)) {
            abort(403, 'Could not verify you are human right now. Please try again.');
        }

        // Cloudflare's always-pass TEST keys (in .env.example) report hostname "example.com" and no action.
        // Allow them for local development only; production must use real keys.
        $testKey = ($result['metadata']['result_with_testing_key'] ?? false) === true;

        // Accept only a fresh, valid token made for this form on one of our hostnames.
        $ok = ($result['success'] ?? false) === true && ($testKey
            ? ! app()->environment('production')
            : ($result['action'] ?? null) === $action && in_array($result['hostname'] ?? null, $hostnames, true));

        if (! $ok) {
            // Record why (no secret or token is logged), so a failure can be diagnosed.
            Log::warning('Turnstile verification failed', [
                'expected_action' => $action,
                'allowed_hostnames' => $hostnames,
                'success' => $result['success'] ?? null,
                'error_codes' => $result['error-codes'] ?? [],
                'action' => $result['action'] ?? null,
                'hostname' => $result['hostname'] ?? null,
            ]);
            abort(403, 'Human verification failed. Please try again.');
        }
    }
}
