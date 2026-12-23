<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Auth\WebsiteTenantPrincipal;
use App\Http\Controllers\Api\Website\OrganizationCsvExportController;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;
use ZipArchive;

final class OrganizationCsvExportTest extends TestCase
{
    private const ORG_A = '11111111-1111-4111-8111-111111111111';
    private const ORG_B = '22222222-2222-4222-8222-222222222222';

    protected function setUp(): void
    {
        parent::setUp();
        Schema::dropIfExists('website_audit_events');
        Schema::dropIfExists('contacts');
        Schema::create('website_audit_events', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->uuid('user_id')->nullable();
            $table->uuid('membership_id')->nullable();
            $table->string('action_key');
            $table->string('entity_type');
            $table->string('entity_id');
            $table->string('http_method');
            $table->string('request_path');
            $table->integer('status_code');
            $table->json('metadata')->nullable();
            $table->timestamp('created_at')->nullable();
        });
        Schema::create('contacts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->string('first_name')->nullable();
            $table->string('middle_name')->nullable();
            $table->string('last_name')->nullable();
            $table->uuid('company_id')->nullable();
            $table->string('job_title')->nullable();
            $table->string('life_status')->nullable();
            $table->uuid('assigned_team_member_id')->nullable();
            $table->timestamps();
            $table->timestampTz('deleted_at')->nullable();
            $table->string('pan_number')->nullable();
            $table->json('raw_json')->nullable();
        });
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('contacts');
        Schema::dropIfExists('website_audit_events');
        parent::tearDown();
    }

    private function request(array $roles, string $scope = 'active'): Request
    {
        $request = Request::create('/api/website/v1/export.zip?scope='.$scope, 'GET');
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A, 'user_id' => 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'membership_id' => 'dddddddd-dddd-4ddd-8ddd-dddddddddddd']);
        $principal = new WebsiteTenantPrincipal(['id' => 'user-a'], $roles, []);
        $request->setUserResolver(static fn () => $principal);
        return $request;
    }

    public function test_export_is_owner_only_and_uses_authenticated_tenant_scope(): void
    {
        if (!class_exists(ZipArchive::class)) $this->markTestSkipped('PHP ZIP extension is required.');

        DB::table('contacts')->insert(['id'=>'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','organization_id'=>self::ORG_A,'first_name'=>'Saurav','middle_name'=>'=2+2','last_name'=>'Chowdhury','pan_number'=>'ABCDE1234F','raw_json'=>'{"secret":"never-export"}','created_at'=>now(),'updated_at'=>now()]);
        DB::table('contacts')->insert(['id'=>'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','organization_id'=>self::ORG_A,'first_name'=>'Archived','deleted_at'=>now(),'created_at'=>now(),'updated_at'=>now()]);
        DB::table('contacts')->insert(['id'=>'cccccccc-cccc-4ccc-8ccc-cccccccccccc','organization_id'=>self::ORG_B,'first_name'=>'Foreign','created_at'=>now(),'updated_at'=>now()]);

        $denied = app(OrganizationCsvExportController::class)->download($this->request(['admin']));
        $this->assertSame(403, $denied->getStatusCode());

        $response = app(OrganizationCsvExportController::class)->download($this->request(['owner']));
        $this->assertSame(200, $response->getStatusCode());
        ob_start();
        $response->sendContent();
        $archiveBytes = ob_get_clean();
        $this->assertIsString($archiveBytes);

        $zipPath = tempnam(sys_get_temp_dir(), 'omni-test-');
        file_put_contents($zipPath, $archiveBytes);
        try {
            $zip = new ZipArchive();
            $this->assertTrue($zip->open($zipPath) === true);
            $csv = $zip->getFromName('contacts.csv');
            $manifest = $zip->getFromName('manifest.json');
            $zip->close();
            $this->assertIsString($csv);
            $this->assertStringContainsString('Saurav', $csv);
            $this->assertStringContainsString("'=2+2", $csv);
            $this->assertStringNotContainsString('Foreign', $csv);
            $this->assertStringNotContainsString('Archived', $csv);
            $this->assertStringNotContainsString('ABCDE1234F', $csv);
            $this->assertStringNotContainsString('never-export', $csv);
            $this->assertIsString($manifest);
            $decoded = json_decode($manifest, true, 512, JSON_THROW_ON_ERROR);
            $this->assertSame(1, $decoded['row_counts']['contacts']);
            $this->assertSame('active', $decoded['scope']);
            $audit = DB::table('website_audit_events')->where('action_key', 'organization.export_downloaded')->first();
            $this->assertNotNull($audit);
            $this->assertSame(self::ORG_A, $audit->organization_id);
        } finally {
            @unlink($zipPath);
        }
    }

    public function test_all_scope_includes_soft_deleted_records_but_still_excludes_other_tenants(): void
    {
        if (!class_exists(ZipArchive::class)) $this->markTestSkipped('PHP ZIP extension is required.');
        DB::table('contacts')->insert(['id'=>'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','organization_id'=>self::ORG_A,'first_name'=>'Active','created_at'=>now(),'updated_at'=>now()]);
        DB::table('contacts')->insert(['id'=>'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','organization_id'=>self::ORG_A,'first_name'=>'Archived','deleted_at'=>now(),'created_at'=>now(),'updated_at'=>now()]);
        DB::table('contacts')->insert(['id'=>'cccccccc-cccc-4ccc-8ccc-cccccccccccc','organization_id'=>self::ORG_B,'first_name'=>'Foreign','created_at'=>now(),'updated_at'=>now()]);
        $response = app(OrganizationCsvExportController::class)->download($this->request(['super_admin'], 'all'));
        ob_start();
        $response->sendContent();
        $bytes = ob_get_clean();
        $path = tempnam(sys_get_temp_dir(), 'omni-test-');
        file_put_contents($path, $bytes);
        try {
            $zip = new ZipArchive();
            $this->assertTrue($zip->open($path) === true);
            $csv = $zip->getFromName('contacts.csv');
            $manifest = json_decode((string) $zip->getFromName('manifest.json'), true, 512, JSON_THROW_ON_ERROR);
            $zip->close();
            $this->assertStringContainsString('Archived', $csv);
            $this->assertStringNotContainsString('Foreign', $csv);
            $this->assertSame(2, $manifest['row_counts']['contacts']);
        } finally {
            @unlink($path);
        }
    }
}
