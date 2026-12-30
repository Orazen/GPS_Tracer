<?php

namespace App\Services;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/** Private pictures of vehicles, drivers and licences. */
class Picture
{
    /** Redraws the uploaded picture, which drops hidden data such as where it was taken. */
    public static function store(Request $request, string $folder): string
    {
        $request->validate(['photo' => 'required|image|mimes:jpg,jpeg,png,webp|max:2048|dimensions:max_width=4000,max_height=4000'],
            ['photo.*' => 'Use a JPG, PNG or WebP picture under 2 MB.']);
        $image = @imagecreatefromstring($request->file('photo')->get());
        abort_unless($image, 422, 'This picture could not be read. Try another one.');
        if (imagesx($image) > 1400) {
            $image = imagescale($image, 1400);
        }
        $flat = imagecreatetruecolor(imagesx($image), imagesy($image));
        imagefill($flat, 0, 0, imagecolorallocate($flat, 255, 255, 255));
        imagecopy($flat, $image, 0, 0, 0, 0, imagesx($image), imagesy($image));
        ob_start();
        imagejpeg($flat, null, 84);
        $path = $folder.'/'.Str::random(32).'.jpg';
        Storage::disk('local')->put($path, ob_get_clean());

        return $path;
    }

    public static function drop(?string $path): void
    {
        if ($path) {
            Storage::disk('local')->delete($path);
        }
    }

    public static function show(?string $path, string $cache = 'private, max-age=2592000')
    {
        abort_unless($path && Storage::disk('local')->exists($path), 404);

        return Storage::disk('local')->response($path, null, ['Cache-Control' => $cache, 'X-Content-Type-Options' => 'nosniff']);
    }
}
