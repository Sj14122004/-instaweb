<?php

namespace App\Http\Controllers;

use App\Models\Site;
use App\Models\SupportTicket;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Help & support: the user's requests to the support team, saved in MySQL. */
class SupportController extends Controller
{
    public const CATEGORIES = ['question', 'problem', 'feedback', 'account'];

    public function index(Request $request): JsonResponse
    {
        return response()->json([
            'tickets' => SupportTicket::where('user_id', $request->user()->id)
                ->latest('id')
                ->get(['id', 'site_id', 'category', 'subject', 'message', 'status', 'created_at']),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'category' => ['required', Rule::in(self::CATEGORIES)],
            'subject' => ['required', 'string', 'min:3', 'max:150'],
            'message' => ['required', 'string', 'min:10', 'max:5000'],
            'site_id' => ['nullable', 'integer'],
        ]);

        // Only link a website the user owns.
        if (! empty($data['site_id']) && ! Site::whereKey($data['site_id'])->where('user_id', $user->id)->exists()) {
            $data['site_id'] = null;
        }

        $ticket = SupportTicket::create([
            'user_id' => $user->id,
            'site_id' => $data['site_id'] ?? null,
            'category' => $data['category'],
            'subject' => trim($data['subject']),
            'message' => trim($data['message']),
            'status' => 'open',
        ]);

        return response()->json(['ticket' => $ticket->only(['id', 'site_id', 'category', 'subject', 'message', 'status', 'created_at'])], 201);
    }
}
