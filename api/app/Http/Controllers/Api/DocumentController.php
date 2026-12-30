<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Document;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class DocumentController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json(Document::with(['vehicle:id,name', 'driver:id,name'])->orderByRaw('expires_on is null')->orderBy('expires_on')->get());
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'vehicle_id' => ['nullable', 'required_without:driver_id', 'prohibits:driver_id', RecordController::own($request, 'vehicles')],
            'driver_id' => ['nullable', RecordController::own($request, 'drivers')],
            'kind' => 'required|in:registration,insurance,inspection,licence,contract,permit,other', 'title' => 'required|string|max:160',
            'expires_on' => 'nullable|date', 'file' => 'nullable|file|mimes:pdf,jpg,jpeg,png|max:2048',
        ], ['file.*' => 'Use a PDF, JPG or PNG under 2 MB.', 'vehicle_id.required_without' => 'Choose a vehicle or a driver.', 'vehicle_id.prohibits' => 'Choose a vehicle or a driver, not both.']);
        unset($data['file']);
        if ($file = $request->file('file')) {
            $data['path'] = $file->storeAs('documents/'.$request->user()->company_id, Str::random(32).'.'.$file->extension(), 'local');
            $data['file_name'] = Str::limit(preg_replace('/[^\pL\pN ._()-]/u', '_', $file->getClientOriginalName()), 120, '');
        }

        return response()->json(Document::create($data), 201);
    }

    public function file(Document $document)
    {
        abort_unless($document->path && Storage::disk('local')->exists($document->path), 404);

        return Storage::disk('local')->download($document->path, $document->file_name, ['X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store']);
    }

    public function destroy(Document $document): JsonResponse
    {
        if ($document->path) {
            Storage::disk('local')->delete($document->path);
        }
        $document->delete();

        return response()->json(['ok' => true]);
    }
}
