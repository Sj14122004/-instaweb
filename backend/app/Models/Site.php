<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Site extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'social_links' => 'array',
            'questions' => 'array',
            'content' => 'array',
            'answers' => 'array',
            'published_content' => 'array',
            'published_at' => 'datetime',
            'progress' => 'integer',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function files(): HasMany
    {
        return $this->hasMany(SiteFile::class);
    }

    public function facts(): HasMany
    {
        return $this->hasMany(Fact::class);
    }

    /** Uploaded photos (the gallery can only show these). */
    public function photos(): HasMany
    {
        return $this->files()->where(function ($q) {
            foreach (['png', 'jpg', 'jpeg', 'webp'] as $ext) {
                $q->orWhereRaw('LOWER(original_name) LIKE ?', ["%.{$ext}"]);
            }
        })->orderBy('id');
    }

    public function logs(): HasMany
    {
        return $this->hasMany(BuildLog::class);
    }
}
