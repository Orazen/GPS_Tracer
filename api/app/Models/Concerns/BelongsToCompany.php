<?php

namespace App\Models\Concerns;

use App\Models\Company;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Auth;

/**
 * Tenant isolation. Whenever someone is signed in, every query on the model is
 * limited to their company, and new rows are stamped with it. Code that runs
 * without a user (engine hooks, console) must filter for itself.
 */
trait BelongsToCompany
{
    protected static function bootBelongsToCompany(): void
    {
        static::addGlobalScope('company', function (Builder $query) {
            if (Auth::check()) {
                $query->where($query->getModel()->getTable().'.company_id', Auth::user()->company_id ?? 0);
            }
        });

        static::creating(function ($model) {
            if (Auth::check()) {
                $model->company_id = Auth::user()->company_id;
            }
        });
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }
}
