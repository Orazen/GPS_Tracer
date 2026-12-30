<?php

namespace App\Models;

use App\Models\Concerns\BelongsToCompany;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TachoDay extends Model
{
    use BelongsToCompany;

    public $timestamps = false;

    protected $guarded = ['id', 'company_id'];

    protected $casts = ['changes' => 'array', 'day' => 'date:Y-m-d'];

    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class);
    }
}
