<?php

namespace App\Models;

use App\Models\Concerns\BelongsToCompany;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;

class AuditLog extends Model
{
    use BelongsToCompany;

    public const UPDATED_AT = null;

    protected $guarded = ['id'];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public static function record(string $action, ?string $subject = null): void
    {
        // Reopening the same screen within ten minutes is one look, not several.
        $same = static::where(['user_id' => Auth::id(), 'action' => $action, 'subject' => $subject])->where('created_at', '>', now()->subMinutes(10));
        if (Str::startsWith($action, 'Viewed') && $same->exists()) {
            return;
        }
        static::create(['user_id' => Auth::id(), 'action' => $action, 'subject' => $subject]);
    }
}
