<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Alert;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AlertController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json(Alert::with('vehicle:id,name,plate')->orderByDesc('happened_at')->limit(200)->get());
    }

    public function read(Request $request): JsonResponse
    {
        $data = $request->validate(['id' => 'nullable|integer']);
        Alert::whereNull('read_at')->when($data['id'] ?? null, fn ($q, $id) => $q->whereKey($id))->update(['read_at' => now()]);

        return response()->json(['ok' => true]);
    }
}
