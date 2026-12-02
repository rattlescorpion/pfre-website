<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('app_user_password_setup_tokens')) {
            return;
        }

        Schema::create('app_user_password_setup_tokens', function (Blueprint $table) {
            $table->id();
            $table->uuid('user_id');
            $table->char('token_hash', 64)->unique();
            $table->timestampTz('expires_at');
            $table->timestampTz('created_at')->useCurrent();

            $table->foreign('user_id')
                ->references('id')
                ->on('app_users')
                ->cascadeOnDelete();

            $table->index(['user_id', 'expires_at'], 'app_user_setup_user_expiry_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('app_user_password_setup_tokens');
    }
};
