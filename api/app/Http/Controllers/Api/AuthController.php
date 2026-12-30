<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Company;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function session(Request $request): JsonResponse
    {
        $user = $request->user()?->load('company');

        return response()->json([
            'app' => [
                'name' => config('tracetruck.name'),
                'demo' => (bool) config('tracetruck.demo_login'),
                'registration' => (bool) config('tracetruck.registration'),
                'mapStyle' => config('tracetruck.map_style'),
            ],
            'user' => $user ? [
                'name' => $user->name, 'email' => $user->email, 'role' => $user->role,
                'platformAdmin' => $user->is_platform_admin,
                'company' => $user->company->only(['id', 'name', 'is_demo', 'plan', 'device_limit', 'speed_limit']),
            ] : null,
        ]);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => 'required|email', 'password' => 'required|string']);
        if (! Auth::attempt($data, true)) {
            throw ValidationException::withMessages(['email' => 'That email and password do not match.']);
        }
        $request->session()->regenerate();

        return $this->session($request);
    }

    public function password(Request $request): JsonResponse
    {
        $data = $request->validate(['current' => 'required|current_password', 'password' => ['required', Password::min(10)]], ['current.current_password' => 'This is not your current password.']);
        $user = $request->user();
        abort_if($user->company->is_demo, 403, 'The demo login has no password.');
        $user->password = $data['password'];
        // Signs out every other computer and phone.
        $user->setRememberToken(Str::random(60));
        $user->save();
        DB::table('sessions')->where('user_id', $user->id)->where('id', '!=', $request->session()->getId())->delete();
        Auth::login($user, true);

        return response()->json(['ok' => true]);
    }

    public function register(Request $request): JsonResponse
    {
        abort_unless(config('tracetruck.registration'), 403, 'New accounts are closed.');
        $data = $request->validate([
            'company' => 'required|string|max:120', 'name' => 'required|string|max:120',
            'email' => 'required|email|max:190|unique:users,email', 'password' => ['required', Password::min(10)],
        ]);
        $user = DB::transaction(function () use ($data) {
            // Whoever installs the app registers first and runs the platform.
            $first = ! User::where('is_platform_admin', true)->exists();
            $user = new User([
                'name' => $data['name'], 'email' => $data['email'], 'password' => $data['password'],
                'role' => 'owner', 'company_id' => Company::create(['name' => $data['company']])->id,
            ]);
            $user->is_platform_admin = $first;
            $user->save();

            return $user;
        });
        Auth::login($user, true);
        $request->session()->regenerate();

        return $this->session($request);
    }

    public function demo(Request $request): JsonResponse
    {
        abort_unless(config('tracetruck.demo') && (config('tracetruck.demo_login') || $request->user()?->is_platform_admin), 404);
        $user = User::whereHas('company', fn ($q) => $q->where('is_demo', true))->where('role', 'owner')->firstOrFail();
        Auth::login($user);
        $request->session()->regenerate();

        return $this->session($request);
    }

    public function logout(Request $request): JsonResponse
    {
        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json(['ok' => true]);
    }
}
