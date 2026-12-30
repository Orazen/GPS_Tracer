<?php

namespace App\Services;

use Carbon\CarbonImmutable;

/**
 * Points out days worth checking against Regulation (EC) 561/2006, for a single driver.
 * It leaves out ferry, team and mobility exceptions, weekly rest and its compensation.
 * Not yet compared with genuine card files, so nothing here is a legal finding.
 */
class DrivingRules
{
    /** @param iterable<object{day:mixed,changes:array}> $days */
    private static function segments(iterable $days): array
    {
        $out = [];
        $previous = null;
        foreach ($days as $d) {
            $start = CarbonImmutable::parse($d->day->toDateString(), 'UTC')->getTimestamp() / 60;
            if ($previous !== null && $start > $previous) {
                $out[] = [$previous, $start, 'unknown']; // no record for the days between
            }
            foreach ($d->changes as $i => [$minute, $activity]) {
                $end = $d->changes[$i + 1][0] ?? 1440;
                if ($end <= $minute) {
                    continue;
                }
                $last = array_key_last($out);
                if ($last !== null && $out[$last][2] === $activity && $out[$last][1] === $start + $minute) {
                    $out[$last][1] = $start + $end;
                } else {
                    $out[] = [$start + $minute, $start + $end, $activity];
                }
            }
            $previous = $start + 1440;
        }

        return $out;
    }

    public static function totals(array $changes): array
    {
        $sum = ['driving' => 0, 'work' => 0, 'available' => 0, 'rest' => 0, 'unknown' => 0];
        foreach ($changes as $i => [$minute, $activity]) {
            $sum[$activity] += max(0, ($changes[$i + 1][0] ?? 1440) - $minute);
        }

        return $sum;
    }

    /** @return array<int, array{day:string,rule:string,text:string}> */
    public static function check(iterable $days): array
    {
        $days = collect($days)->sortBy(fn ($d) => $d->day->toDateString())->values();
        if ($days->isEmpty()) {
            return [];
        }
        $segments = self::segments($days);
        $found = [];
        $add = function (float|int $minute, string $rule, string $text) use (&$found) {
            $found[] = ['day' => gmdate('Y-m-d', (int) $minute * 60), 'rule' => $rule, 'text' => $text];
        };
        $h = fn (int|float $m) => intdiv((int) $m, 60).' h '.str_pad((string) ((int) $m % 60), 2, '0', STR_PAD_LEFT);

        // 4 h 30 of driving needs a 45-minute break, or 15 and then 30.
        $driven = 0;
        $half = false;
        $told = false;
        foreach ($segments as [$from, $to, $what]) {
            $long = $to - $from;
            if ($what === 'driving') {
                $driven += $long;
                if ($driven > 270 && ! $told) {
                    $add($from, 'break', 'More than 4 h 30 of driving without a full 45-minute break');
                    $told = true;
                }
            } elseif (($what === 'rest' || $what === 'unknown') && ($long >= 45 || ($half && $long >= 30))) {
                [$driven, $half, $told] = [0, false, false];
            } elseif ($what === 'rest' && $long >= 15) {
                $half = true;
            }
        }

        // Working periods run from one daily rest to the next.
        $periods = [];
        $open = null;
        foreach ($segments as $s) {
            [$from, $to, $what] = $s;
            if ($what === 'unknown' || ($what === 'rest' && $to - $from >= 540)) {
                if ($open) {
                    $periods[] = $open + ['next' => $s];
                    $open = null;
                }
            } elseif ($open || $what !== 'rest') {
                $open ??= ['start' => $from, 'driving' => 0, 'rests' => []];
                $open['driving'] += $what === 'driving' ? $to - $from : 0;
                if ($what === 'rest') {
                    $open['rests'][] = $to - $from;
                }
            }
        }
        $extended = [];
        $reduced = 0;
        foreach ($periods as $p) {
            $week = gmdate('o-W', (int) $p['start'] * 60);
            if ($p['driving'] > 600) {
                $add($p['start'], 'daily driving', $h($p['driving']).' of driving, the most is 10 h');
            } elseif ($p['driving'] > 540 && ($extended[$week] = ($extended[$week] ?? 0) + 1) > 2) {
                $add($p['start'], 'daily driving', 'Third day over 9 h in one week, two are allowed');
            }
            [$from, $to, $what] = $p['next'];
            if ($what === 'unknown') {
                continue;
            }
            // Only the part of the rest inside 24 hours from the start of the day counts.
            $rest = max(0, min($to, $p['start'] + 1440) - $from);
            if ($rest < 540) {
                $add($p['start'], 'daily rest', $h($rest).' of rest within 24 hours, at least 9 h is needed');
            } elseif ($rest < 660 && ! collect($p['rests'])->contains(fn ($r) => $r >= 180) && ++$reduced > 3) {
                $add($p['start'], 'daily rest', 'Fourth rest under 11 h since the last weekly rest, three are allowed');
            }
            if ($to - $from >= 1440) {
                $reduced = 0;
            }
        }

        $weeks = $days->groupBy(fn ($d) => CarbonImmutable::parse($d->day->toDateString())->startOfWeek()->toDateString())
            ->map(fn ($g) => $g->sum(fn ($d) => self::totals($d->changes)['driving']));
        foreach ($weeks as $monday => $minutes) {
            $at = CarbonImmutable::parse($monday, 'UTC');
            if ($minutes > 3360) {
                $add($at->getTimestamp() / 60, 'weekly driving', $h($minutes).' of driving in the week, the most is 56 h');
            }
            $both = $minutes + ($weeks[$at->addWeek()->toDateString()] ?? 0);
            if ($both > 5400) {
                $add($at->getTimestamp() / 60, 'two-week driving', $h($both).' of driving in two weeks, the most is 90 h');
            }
        }
        usort($found, fn ($a, $b) => $b['day'] <=> $a['day']);

        return $found;
    }
}
