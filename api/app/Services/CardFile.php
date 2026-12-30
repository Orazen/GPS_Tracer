<?php

namespace App\Services;

use InvalidArgumentException;

/**
 * Reads a driver card download (.ddd, .c1b, .esm). Layout from Annex 1B/1C of the EU tachograph rules:
 * blocks of file id (2 bytes), kind (1), length (2) and data. Signatures are not checked.
 */
class CardFile
{
    public const ACTIVITIES = ['rest', 'available', 'work', 'driving'];

    private const IDENTIFICATION = 0x0520;

    private const ACTIVITY = 0x0504;

    /** @return array{card_no:?string,holder:?string,expires:?string,days:array<string,array{km:int,changes:array}>} */
    public static function read(string $bytes): array
    {
        if (str_starts_with($bytes, "\x76")) {
            throw new InvalidArgumentException('This file comes from the vehicle unit. Upload the download from the driver card.');
        }
        $blocks = [];
        for ($at = 0; $at + 5 <= strlen($bytes);) {
            ['id' => $id, 'kind' => $kind, 'length' => $length] = unpack('nid/Ckind/nlength', $bytes, $at);
            if ($at + 5 + $length > strlen($bytes)) {
                throw new InvalidArgumentException('This file is cut off or is not a driver card download.');
            }
            // Kinds 1 and 3 are signatures. Kind 2 is the second-generation copy of the same data.
            if (in_array($kind, [0, 2], true) && ! isset($blocks[$id])) {
                $blocks[$id] = substr($bytes, $at + 5, $length);
            }
            $at += 5 + $length;
        }
        if (! isset($blocks[self::ACTIVITY]) || strlen($blocks[self::ACTIVITY]) < 16) {
            throw new InvalidArgumentException('No driver activity was found in this file. Is it a driver card download?');
        }
        $id = $blocks[self::IDENTIFICATION] ?? '';

        return [
            'card_no' => strlen($id) >= 17 ? (self::text(substr($id, 1, 16)) ?: null) : null,
            'expires' => strlen($id) >= 65 ? gmdate('Y-m-d', unpack('N', $id, 61)[1]) : null,
            'holder' => strlen($id) >= 137 ? (trim(self::name(substr($id, 101, 36)).' '.self::name(substr($id, 65, 36))) ?: null) : null,
            'days' => self::days($blocks[self::ACTIVITY]),
        ];
    }

    /** Days sit in a ring: the newest may start near the end and run on from the beginning. */
    private static function days(string $block): array
    {
        ['old' => $at, 'new' => $newest] = unpack('nold/nnew', $block);
        $ring = substr($block, 4);
        $size = strlen($ring);
        if ($at >= $size || $newest >= $size) {
            throw new InvalidArgumentException('The activity record in this file is damaged.');
        }
        $take = fn (int $from, int $n) => substr($ring.$ring, $from, $n);
        $days = [];
        for ($i = 0; $i < 1200; $i++) {
            $head = unpack('nprevious/nlength/Ndate/npresence/nkm', $take($at, 12));
            if ($head['length'] < 14 || $head['length'] > min($size, 2900) || $head['length'] % 2) {
                if ($i === 0) {
                    throw new InvalidArgumentException('The activity record in this file is damaged.');
                }
                break;
            }
            $changes = [];
            foreach (unpack('n*', $take($at + 12, $head['length'] - 12)) as $word) {
                $minute = $word & 0x07FF;
                if ($minute >= 1440 || ($changes && $minute < end($changes)[0])) {
                    continue;
                }
                // Card out of the unit and nothing entered by hand: nobody knows what the driver did.
                $unknown = ($word & 0x2000) && ! ($word & 0x4000);
                $changes[] = [$minute, $unknown ? 'unknown' : self::ACTIVITIES[($word >> 11) & 3]];
            }
            if ($head['date'] > 0 && $changes) {
                $days[gmdate('Y-m-d', $head['date'])] = ['km' => $head['km'], 'changes' => $changes];
            }
            if ($at === $newest) {
                break;
            }
            $at = ($at + $head['length']) % $size;
        }
        ksort($days);

        return $days;
    }

    /** The first byte of a name says which character set it uses. */
    private static function name(string $raw): string
    {
        $page = ord($raw[0]);

        return self::text(substr($raw, 1), $page >= 1 && $page <= 16 && $page !== 12 ? 'ISO-8859-'.$page : 'ISO-8859-1');
    }

    private static function text(string $raw, string $set = 'ISO-8859-1'): string
    {
        return trim(preg_replace('/[\x00-\x1F\x7F-\x9F]/u', '', mb_convert_encoding(str_replace("\xFF", '', $raw), 'UTF-8', $set)));
    }
}
