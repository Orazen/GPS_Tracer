<?php

namespace App\Services;

use RuntimeException;

/**
 * Speaks real tracker protocols to the GPS engine, byte for byte, so the whole path
 * (port, decoder, engine, this app) can be exercised without hardware.
 */
class TrackerSignal
{
    /** @var resource|null */
    private $socket = null;

    private int $serial = 1;

    public function __construct(private string $protocol, private int $port, private string $id) {}

    /** @param array{time:int,lat:float,lon:float,speed:float,course:float,ignition:bool,odometer?:float,volts?:float,rpm?:int,fuel?:int,coolant?:int,load?:int} $p */
    public function send(array $p): void
    {
        $this->sendMany([$p]);
    }

    /** @param array<int, array{time:int,lat:float,lon:float,speed:float,course:float,ignition:bool,odometer?:float,volts?:float,rpm?:int,fuel?:int,coolant?:int,load?:int}> $points oldest first */
    public function sendMany(array $points): void
    {
        if ($this->protocol === 'osmand') {
            foreach ($points as $p) {
                $this->http($p);
            }

            return;
        }
        $this->connect();
        if ($this->protocol === 'teltonika') {
            foreach (array_chunk($points, 10) as $chunk) {
                $this->write($this->teltonika($chunk));
                $this->read(4);
            }

            return;
        }
        foreach ($points as $p) {
            $this->write(match ($this->protocol) {
                'gt06' => $this->gt06(0x12, $this->gt06Location($p)),
                'h02' => $this->h02($p),
                'gps103' => $this->gps103($p),
                default => throw new RuntimeException('No simulator for '.$this->protocol),
            });
        }
    }

    public function close(): void
    {
        if ($this->socket) {
            fclose($this->socket);
            $this->socket = null;
        }
    }

    private function connect(): void
    {
        if ($this->socket && ! feof($this->socket)) {
            return;
        }
        $host = config('tracetruck.engine.tracker_host');
        $socket = @stream_socket_client("tcp://{$host}:{$this->port}", $code, $message, 3);
        if (! $socket) {
            throw new RuntimeException("Could not reach the GPS engine on port {$this->port}: {$message}");
        }
        stream_set_timeout($socket, 3);
        $this->socket = $socket;
        if ($this->protocol === 'teltonika') {
            $this->write(pack('n', strlen($this->id)).$this->id);
            if ($this->read(1) !== "\x01") {
                throw new RuntimeException('The GPS engine did not accept this IMEI.');
            }
        } elseif ($this->protocol === 'gt06') {
            $this->write($this->gt06(0x01, hex2bin(str_pad($this->id, 16, '0', STR_PAD_LEFT))));
            $this->read(10);
        } elseif ($this->protocol === 'gps103') {
            $this->write("##,imei:{$this->id},A;");
            $this->read(4);
        }
    }

    private function write(string $bytes): void
    {
        if (@fwrite($this->socket, $bytes) !== strlen($bytes)) {
            $this->close();
            throw new RuntimeException('The GPS engine closed the connection.');
        }
    }

    private function read(int $length): string
    {
        return (string) fread($this->socket, $length);
    }

    /** Teltonika Codec 8 AVL packet. */
    private function teltonika(array $points): string
    {
        $data = "\x08".chr(count($points));
        foreach ($points as $p) {
            $one = [239 => $p['ignition'] ? 1 : 0, 240 => $p['speed'] > 1 ? 1 : 0, 21 => 4];
            $two = [66 => (int) round(($p['volts'] ?? ($p['ignition'] ? 27.8 : 25.1)) * 1000), 67 => 4050];
            if (isset($p['rpm'])) {
                // OBD trackers and CAN adapters number the same values differently.
                $obd = $p['obd'] ?? false;
                $one += [32 => $p['coolant'], 31 => $p['load'], $obd ? 48 : 89 => $p['fuel']];
                $two[$obd ? 36 : 85] = $p['rpm'];
            }
            $four = [16 => (int) ($p['odometer'] ?? 0)];
            $io = fn (array $values, string $format) => chr(count($values)).implode('', array_map(fn ($id, $v) => chr($id).pack($format, $v), array_keys($values), $values));
            $data .= pack('J', $p['time'] * 1000)."\x00"
                .pack('N', (int) round($p['lon'] * 1e7) & 0xFFFFFFFF).pack('N', (int) round($p['lat'] * 1e7) & 0xFFFFFFFF)
                .pack('n', 60).pack('n', (int) $p['course']).chr(11).pack('n', (int) round($p['speed']))
                ."\x00".chr(count($one) + count($two) + count($four)).$io($one, 'C').$io($two, 'n').$io($four, 'N').chr(0);
        }
        $data .= chr(count($points));

        return pack('NN', 0, strlen($data)).$data.pack('N', self::crc($data, 0x0000));
    }

    private function gt06(int $type, string $body): string
    {
        $inner = chr(strlen($body) + 5).chr($type).$body.pack('n', $this->serial++ & 0xFFFF);

        return "\x78\x78".$inner.pack('n', self::crc($inner, 0xFFFF, 0x8408) ^ 0xFFFF)."\r\n";
    }

    private function gt06Location(array $p): string
    {
        $date = '';
        foreach (['y', 'n', 'j', 'G', 'i', 's'] as $part) {
            $date .= chr((int) gmdate($part, $p['time']));
        }
        $flags = ((int) $p['course'] % 360) | 0x1000 | 0x4000 | ($p['ignition'] ? 0x8000 : 0)
            | ($p['lat'] >= 0 ? 0x0400 : 0) | ($p['lon'] < 0 ? 0x0800 : 0);

        return $date.chr(0xCB).pack('NN', (int) round(abs($p['lat']) * 1800000), (int) round(abs($p['lon']) * 1800000))
            .chr((int) round($p['speed'])).pack('n', $flags).pack('n', 222).chr(1).pack('n', 1000)."\x00\x10\x01";
    }

    private function h02(array $p): string
    {
        return sprintf("*HQ,%s,V1,%s,A,%s,%s,%.2F,%d,%s,%s#",
            $this->id, gmdate('His', $p['time']),
            self::nmea($p['lat'], 2, 'N', 'S'), self::nmea($p['lon'], 3, 'E', 'W'),
            $p['speed'] / Engine::KMH_PER_KNOT, $p['course'], gmdate('dmy', $p['time']), $p['ignition'] ? 'FFFFFFFF' : 'FFFFFBFF');
    }

    private function gps103(array $p): string
    {
        return sprintf('imei:%s,tracker,%s,,F,%s.000,A,%s,%s,%.2F,%d;',
            $this->id, gmdate('ymdHis', $p['time']), gmdate('His', $p['time']),
            self::nmea($p['lat'], 2, 'N', 'S'), self::nmea($p['lon'], 3, 'E', 'W'), $p['speed'] / Engine::KMH_PER_KNOT, $p['course']);
    }

    private function http(array $p): void
    {
        $url = 'http://'.config('tracetruck.engine.tracker_host').':'.$this->port.'/?'.http_build_query([
            'id' => $this->id, 'lat' => $p['lat'], 'lon' => $p['lon'], 'timestamp' => $p['time'],
            'speed' => round($p['speed'] / Engine::KMH_PER_KNOT, 2), 'bearing' => (int) $p['course'],
            'ignition' => $p['ignition'] ? 'true' : 'false', 'batt' => 82,
        ]);
        \Illuminate\Support\Facades\Http::connectTimeout(3)->timeout(10)->retry(3, 1000)->get($url)->throw();
    }

    private static function nmea(float $value, int $digits, string $positive, string $negative): string
    {
        $degrees = (int) floor(abs($value));

        return sprintf('%0'.$digits.'d%07.4F,%s', $degrees, (abs($value) - $degrees) * 60, $value >= 0 ? $positive : $negative);
    }

    /** Reflected CRC-16: 0xA001 is CRC-16/IBM (Teltonika), 0x8408 is X.25 (GT06). */
    private static function crc(string $bytes, int $crc, int $poly = 0xA001): int
    {
        foreach (str_split($bytes) as $byte) {
            $crc ^= ord($byte);
            for ($i = 0; $i < 8; $i++) {
                $crc = $crc & 1 ? ($crc >> 1) ^ $poly : $crc >> 1;
            }
        }

        return $crc;
    }
}
