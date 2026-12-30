<?php

namespace App\Models;

use App\Models\Concerns\BelongsToCompany;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Order extends Model
{
    use BelongsToCompany;

    protected $guarded = ['id', 'company_id'];

    protected $casts = ['price' => 'float', 'due_on' => 'date:Y-m-d'];

    public function partner(): BelongsTo
    {
        return $this->belongsTo(Partner::class);
    }

    public function material(): BelongsTo
    {
        return $this->belongsTo(Material::class);
    }

    public function loads(): HasMany
    {
        return $this->hasMany(Load::class);
    }
}
