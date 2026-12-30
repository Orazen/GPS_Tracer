<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Usage: role:owner or role:owner,dispatcher or role:platform. */
class EnsureRole
{
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $user = $request->user();
        $allowed = in_array('platform', $roles, true) ? $user->is_platform_admin : in_array($user->role, $roles, true);
        abort_unless($allowed, 403, 'Your role does not allow this.');

        return $next($request);
    }
}
