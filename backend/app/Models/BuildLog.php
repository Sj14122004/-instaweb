<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class BuildLog extends Model
{
    public const UPDATED_AT = null;

    protected $guarded = [];

    protected function casts(): array
    {
        return ['progress' => 'integer'];
    }
}
