<?php

namespace App\Services;

/** Builds an invented driver card in the real file layout, for the demo and the tests. */
class DemoCard
{
    /** @param array<string, array{km:int,changes:array<int,array{int,string}>}> $days */
    public static function make(string $cardNo, string $surname, string $first, array $days, int $ring = 13776, int $start = 0): string
    {
        $name = fn (string $s) => "\x01".str_pad(mb_convert_encoding($s, 'ISO-8859-1', 'UTF-8'), 35);
        $id = "\x1A".str_pad($cardNo, 16).$name('Demo authority').pack('NNN', strtotime('2024-01-01 UTC'), strtotime('2024-01-01 UTC'), strtotime('2029-01-01 UTC'))
            .$name($surname).$name($first).hex2bin('19850101').'it';
        $data = str_repeat("\0", $ring);
        $at = $newest = $start;
        $previous = 0;
        foreach ($days as $day => $d) {
            $words = '';
            foreach ($d['changes'] as [$minute, $activity]) {
                $words .= pack('n', $activity === 'unknown' ? 0x2000 | $minute : array_search($activity, CardFile::ACTIVITIES, true) << 11 | $minute);
            }
            $length = 12 + strlen($words);
            foreach (str_split(pack('nnNnn', $previous, $length, strtotime($day.' UTC'), 1, $d['km']).$words) as $i => $byte) {
                $data[($at + $i) % $ring] = $byte;
            }
            [$newest, $previous, $at] = [$at, $length, ($at + $length) % $ring];
        }
        $block = fn (int $file, int $kind, string $body) => pack('nCn', $file, $kind, strlen($body)).$body;

        return $block(0x0002, 0, str_repeat("\0", 25)).$block(0x0520, 0, $id).$block(0x0520, 1, str_repeat("\xAA", 128))
            .$block(0x0504, 0, pack('nn', $start, $newest).$data).$block(0x0504, 1, str_repeat("\xAA", 128));
    }

    /** An ordinary working day. */
    public static function day(int $start, int $morning, int $break, int $afternoon): array
    {
        $t = $start;
        $out = [[0, 'rest'], [$t, 'work'], [$t += 20, 'driving'], [$t += $morning, 'rest'], [$t += $break, 'driving'], [$t += $afternoon, 'work'], [$t += 25, 'rest']];

        return ['km' => (int) round(($morning + $afternoon) * 1.2), 'changes' => $out];
    }
}
