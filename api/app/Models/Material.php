<?php

namespace App\Models;

use App\Models\Concerns\BelongsToCompany;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Material extends Model
{
    use BelongsToCompany;

    protected $guarded = ['id', 'company_id'];

    protected $casts = ['buy_price' => 'float', 'sell_price' => 'float'];

    public function movements(): HasMany
    {
        return $this->hasMany(StockMovement::class);
    }
}
