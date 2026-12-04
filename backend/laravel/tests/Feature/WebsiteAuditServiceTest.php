<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Shared\AuditService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Database\Schema\Blueprint;
use Tests\TestCase;

final class WebsiteAuditServiceTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Schema::dropIfExists('website_audit_events');
        Schema::create('website_audit_events', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->uuid('user_id');
            $table->uuid('membership_id');
            $table->string('action_key');
            $table->string('entity_type');
            $table->text('entity_id')->nullable();
            $table->string('http_method', 12);
            $table->text('request_path');
            $table->string('request_id')->nullable();
            $table->unsignedSmallInteger('status_code');
            $table->string('ip_address')->nullable();
            $table->text('user_agent')->nullable();
            $table->text('metadata');
            $table->timestamp('created_at')->nullable();
        });
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('website_audit_events');
        parent::tearDown();
    }

    public function test_audit_event_is_attributed_to_the_authenticated_tenant(): void
    {
        $request = Request::create('/api/website/v1/projects/pfre-project/buildings', 'POST');
        $request->attributes->set('website_tenant', [
            'organization_id' => '00000000-0000-4000-8000-000000000001',
            'user_id' => '00000000-0000-4000-8000-000000000002',
            'membership_id' => '00000000-0000-4000-8000-000000000003',
        ]);
        $response = response()->json(['success' => true, 'data' => ['id' => 'building-ci-1']], 201);

        app(AuditService::class)->logWebsiteRequest($request, $response);
        $event = DB::table('website_audit_events')->first();

        $this->assertNotNull($event);
        $this->assertSame('00000000-0000-4000-8000-000000000001', $event->organization_id);
        $this->assertSame('00000000-0000-4000-8000-000000000002', $event->user_id);
        $this->assertSame('00000000-0000-4000-8000-000000000003', $event->membership_id);
        $this->assertSame('POST', $event->http_method);
        $this->assertSame('/api/website/v1/projects/pfre-project/buildings', $event->request_path);
        $this->assertSame('building-ci-1', $event->entity_id);
        $this->assertSame(201, (int) $event->status_code);
    }
}
