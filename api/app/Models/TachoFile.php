<?php

namespace App\Models;

use App\Models\Concerns\BelongsToCompany;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TachoFile extends Model
{
    use BelongsToCompany;

    protected $guarded = ['id', 'company_id'];

    protected $hidden = ['path', 'sha256'];

    protected $casts = ['from_day' => 'date:Y-m-d', 'to_day' => 'date:Y-m-d', 'is_simulated' => 'boolean'];

    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class);
    }
}
