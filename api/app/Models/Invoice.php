<?php

namespace App\Models;

use App\Models\Concerns\BelongsToCompany;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Invoice extends Model
{
    use BelongsToCompany;

    protected $guarded = ['id', 'company_id'];

    protected $casts = ['net' => 'float', 'vat_rate' => 'float', 'total' => 'float', 'issued_on' => 'date:Y-m-d', 'due_on' => 'date:Y-m-d'];

    public function partner(): BelongsTo
    {
        return $this->belongsTo(Partner::class);
    }

    public function sourceLoad(): BelongsTo
    {
        return $this->belongsTo(Load::class, 'load_id');
    }

    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }
}
