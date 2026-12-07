#!/usr/bin/env bash
# Coolify 4.5.2 creates empty SERVICE_NAME_* environment rows on Compose deploys.
# They are stored without encryption, which breaks decryption in the application
# configuration page (HTTP 500) and can block log redaction and preview deploys.
#
# The cleanup is intentionally conservative:
#   - empty or SERVICE_NAME_* rows with an invalid payload are deleted,
#   - plain boolean scalars ("true"/"false"/"0"/"1") are encrypted in place,
#   - anything else is reported and left untouched. This avoids deleting real
#     secrets if the application key was rotated.
set -euo pipefail

APP_UUID="${APP_UUID:-unybh02lltjm3wfy6eig3bh0}"

CODE="$(base64 -w0 <<'PHP'
$a = App\Models\Application::where("uuid", getenv("APP_UUID"))->first();
if (! $a) {
    echo "coolify-empty-env: application not found\n";
    exit(0);
}

$delete = [];
$repair = [];

foreach (DB::table("environment_variables")
    ->where("resourceable_type", App\Models\Application::class)
    ->where("resourceable_id", $a->id)
    ->get() as $row) {
    $raw = (string) $row->value;
    try {
        Illuminate\Support\Facades\Crypt::decrypt($raw);
        continue;
    } catch (Throwable $e) {
        // invalid payload, inspect it below
    }

    if ($raw === "" || str_starts_with($row->key, "SERVICE_NAME_")) {
        $delete[] = $row->id;
        echo "coolify-empty-env: delete ".$row->key." id=".$row->id." (empty or invalid)\n";
        continue;
    }

    if (in_array($raw, ["true", "false", "0", "1"], true)) {
        $repair[$row->id] = Illuminate\Support\Facades\Crypt::encrypt($raw);
        echo "coolify-empty-env: repair ".$row->key." id=".$row->id." (plain boolean)\n";
        continue;
    }

    echo "coolify-empty-env: WARN invalid ".$row->key." id=".$row->id." left untouched\n";
}

if ($delete) {
    DB::table("environment_variables")->whereIn("id", $delete)->delete();
}

foreach ($repair as $id => $value) {
    DB::table("environment_variables")->where("id", $id)->update(["value" => $value]);
}

echo "coolify-empty-env: deleted=".count($delete)." repaired=".count($repair)."\n";
PHP
)"

docker exec -e APP_UUID="$APP_UUID" coolify php artisan tinker --execute="eval(base64_decode('$CODE'));"
