<?php

namespace App\Services;

use RuntimeException;

/** The AI provider is down, rate-limited, misconfigured or returned unusable output. */
class AiUnavailableException extends RuntimeException
{
}
