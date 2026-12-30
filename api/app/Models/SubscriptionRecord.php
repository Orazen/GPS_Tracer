<?php

namespace App\Models;

use App\Models\Concerns\BelongsToCompany;
use Illuminate\Database\Eloquent\Model;

class SubscriptionRecord extends Model
{
    use BelongsToCompany;

    protected $guarded = ['id', 'company_id'];

    protected $casts = ['price' => 'float', 'total' => 'float', 'paid_on' => 'date:Y-m-d'];
}
