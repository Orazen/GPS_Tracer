<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Driver;
use App\Models\TachoDay;
use App\Models\TachoFile;
use App\Services\CardFile;
use App\Services\DrivingRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use InvalidArgumentException;

class TachoController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json([
            'drivers' => Driver::orderBy('name')->get(['id', 'name', 'card_no', 'card_expires'])->map(fn ($d) => $d->toArray() + ['last_day' => TachoDay::where('driver_id', $d->id)->max('day')]),
            'files' => TachoFile::with('driver:id,name')->orderByDesc('id')->limit(100)->get(),
        ]);
    }

    public function show(Driver $driver): JsonResponse
    {
        AuditLog::record('Viewed tachograph hours', $driver->name);
        // A few extra weeks before the shown ones, so rules that look back start correctly.
        $last = TachoDay::where('driver_id', $driver->id)->max('day');
        $days = $last ? TachoDay::where('driver_id', $driver->id)->where('day', '>', \Carbon\Carbon::parse($last)->subDays(56)->toDateString())->orderBy('day')->get() : collect();
        $shown = $days->take(-28)->values();
        $from = $shown->first()?->day->toDateString();

        return response()->json([
            'driver' => $driver->only(['id', 'name', 'card_no', 'card_expires']),
            'days' => $shown->map(fn ($d) => ['day' => $d->day->toDateString(), 'km' => $d->km, 'changes' => $d->changes, 'totals' => DrivingRules::totals($d->changes)]),
            'findings' => array_values(array_filter(DrivingRules::check($days), fn ($f) => $f['day'] >= $from)),
            'simulated' => TachoFile::where('driver_id', $driver->id)->where('is_simulated', true)->exists(),
        ]);
    }

    public function store(Request $request, Driver $driver): JsonResponse
    {
        $request->validate(['file' => 'required|file|max:2048']);
        $file = $request->file('file');
        $row = self::import($driver, $file->get(), $file->getClientOriginalName(), $request->boolean('other_card'));
        AuditLog::record('Imported a tachograph file', $driver->name);

        return response()->json($row, 201);
    }

    public static function import(Driver $driver, string $bytes, string $name, bool $otherCard = false, bool $simulated = false): TachoFile
    {
        try {
            $card = CardFile::read($bytes);
        } catch (InvalidArgumentException $e) {
            abort(422, $e->getMessage());
        }
        abort_unless($card['days'], 422, 'The card holds no recorded days.');
        $hash = hash('sha256', $bytes);
        abort_if(TachoFile::where('company_id', $driver->company_id)->where('sha256', $hash)->exists(), 422, 'This file was already imported.');
        // The last two characters change when a card is replaced or renewed.
        $person = fn (?string $no) => $no ? substr($no, 0, 14) : null;
        abort_if(! $otherCard && $driver->card_no && $card['card_no'] && $person($driver->card_no) !== $person($card['card_no']), 422, 'This card belongs to '.($card['holder'] ?? 'someone else').', not to '.$driver->name.'. Choose the right driver.');

        return DB::transaction(function () use ($driver, $bytes, $name, $card, $hash, $simulated) {
            // The original is kept unchanged, because the rules ask for it.
            $path = "tachograph/{$driver->company_id}/".Str::random(32).'.ddd';
            $row = new TachoFile(['driver_id' => $driver->id, 'file_name' => Str::limit(basename($name), 120, ''), 'path' => $path, 'sha256' => $hash, 'card_no' => $card['card_no'],
                'card_holder' => $card['holder'], 'from_day' => array_key_first($card['days']), 'to_day' => array_key_last($card['days']), 'is_simulated' => $simulated]);
            $row->company_id = $driver->company_id;
            $row->save();
            foreach ($card['days'] as $day => $d) {
                // The last day on a card is often half full, so a later file with more of it wins.
                $known = TachoDay::where('driver_id', $driver->id)->whereDate('day', $day)->first();
                if ($known && count($known->changes) > count($d['changes'])) {
                    continue;
                }
                $known ??= new TachoDay(['driver_id' => $driver->id, 'day' => $day]);
                $known->fill(['tacho_file_id' => $row->id, 'km' => $d['km'], 'changes' => $d['changes']]);
                $known->company_id = $driver->company_id;
                $known->save();
            }
            $driver->update(['card_no' => $card['card_no'] ?? $driver->card_no, 'card_expires' => $card['expires'] ?? $driver->card_expires]);
            Storage::disk('local')->put($path, $bytes);

            return $row;
        });
    }

    public function file(TachoFile $file)
    {
        abort_unless(Storage::disk('local')->exists($file->path), 404);

        return Storage::disk('local')->download($file->path, preg_replace('/[^\pL\pN ._()-]/u', '_', $file->file_name), ['X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store']);
    }
}
