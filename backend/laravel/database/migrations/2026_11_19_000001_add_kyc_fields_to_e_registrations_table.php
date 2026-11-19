<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('e_registrations', function (Blueprint $table): void {
            $table->string('pan_number', 10)->nullable();
            $table->string('aadhaar_number', 12)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('e_registrations', function (Blueprint $table): void {
            $table->dropColumn(['pan_number', 'aadhaar_number']);
        });
    }
};
