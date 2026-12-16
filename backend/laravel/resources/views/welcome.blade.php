<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#1155CC">
    <title>PFRE Operations | Property Finder Real Estate</title>
    <meta name="description" content="Property Finder Real Estate operations workspace. Sign in to manage CRM, property inventory and team operations.">
    <link rel="preconnect" href="https://fonts.bunny.net">
    <link href="https://fonts.bunny.net/css?family=montserrat:400,500,600,700,800" rel="stylesheet">
    @vite(['resources/css/app.css'])
    <style>
        :root{color-scheme:light;--pfre-blue:#1155cc;--pfre-blue-dark:#0b3f9c;--pfre-ink:#172033;--pfre-muted:#64748b;--pfre-line:#e5eaf2;--pfre-bg:#f5f8fd}
        *{box-sizing:border-box}
        html{min-width:320px;scroll-behavior:smooth}
        body{margin:0;background:var(--pfre-bg);color:var(--pfre-ink);font-family:Montserrat,Inter,system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased}
        a{color:inherit}
        .site-header{background:#fff;border-bottom:1px solid var(--pfre-line)}
        .header-inner{width:min(1160px,100% - 40px);min-height:76px;margin:auto;display:flex;align-items:center;justify-content:space-between;gap:20px}
        .brand{display:inline-flex;flex-direction:column;text-decoration:none;line-height:1.12}
        .brand-main{font-size:17px;font-weight:800;letter-spacing:-.045em;color:var(--pfre-blue)}
        .brand-sub{margin-top:5px;font-size:10px;font-weight:700;letter-spacing:.25em;color:#64748b}
        .button{display:inline-flex;min-height:46px;align-items:center;justify-content:center;padding:0 21px;border-radius:9px;background:var(--pfre-blue);color:#fff;text-decoration:none;font-size:13px;font-weight:700;box-shadow:0 5px 14px #1155cc26;transition:background .18s,transform .18s}
        .button:hover{background:var(--pfre-blue-dark);transform:translateY(-1px)}
        .button:focus-visible,.brand:focus-visible{outline:3px solid #93b4ff;outline-offset:3px}
        .main{width:min(1160px,100% - 40px);margin:0 auto;padding:70px 0 76px}
        .hero{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(340px,.95fr);align-items:center;gap:56px}
        .eyebrow{display:inline-flex;align-items:center;gap:9px;color:var(--pfre-blue);font-size:11px;font-weight:800;letter-spacing:.13em;text-transform:uppercase}
        .eyebrow:before{content:"";width:23px;height:2px;background:var(--pfre-blue);border-radius:3px}
        h1{max-width:650px;margin:20px 0 18px;font-size:clamp(36px,5vw,58px);line-height:1.12;letter-spacing:-.055em;font-weight:800;color:#101828}
        .intro{max-width:560px;margin:0;color:#59677d;font-size:16px;line-height:1.85}
        .hero-actions{display:flex;align-items:center;gap:15px;margin-top:30px}
        .secure-note{font-size:11px;color:#7b8798}
        .module-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
        .module{min-height:176px;padding:22px;border:1px solid var(--pfre-line);border-radius:15px;background:#fff;box-shadow:0 8px 24px #1d35570a}
        .module-wide{grid-column:1/-1;min-height:148px}
        .module-number{display:grid;width:38px;height:38px;place-items:center;border-radius:11px;background:#edf3ff;color:var(--pfre-blue);font-size:12px;font-weight:800}
        .module h2{margin:18px 0 7px;font-size:15px;line-height:1.4;font-weight:800;letter-spacing:-.02em}
        .module p{margin:0;color:var(--pfre-muted);font-size:12px;line-height:1.7}
        .module-wide h2{margin-top:14px}
        .trust-strip{display:flex;flex-wrap:wrap;gap:12px 26px;margin-top:42px;padding-top:22px;border-top:1px solid var(--pfre-line);color:#64748b;font-size:11px;font-weight:600}
        .trust-strip span:before{content:"✓";margin-right:7px;color:#16835d;font-weight:800}
        footer{border-top:1px solid var(--pfre-line);background:#fff;padding:20px;text-align:center;color:#7b8798;font-size:11px}
        @media(max-width:800px){.main{padding:48px 0 56px}.hero{grid-template-columns:1fr;gap:36px}.module-grid{grid-template-columns:repeat(2,minmax(0,1fr))}h1{max-width:620px}.trust-strip{margin-top:30px}}
        @media(max-width:480px){.header-inner{width:calc(100% - 32px);min-height:68px}.brand-main{font-size:15px}.button{min-height:42px;padding:0 15px;font-size:12px}.main{width:calc(100% - 32px);padding:39px 0 44px}.eyebrow{font-size:9px;letter-spacing:.1em}h1{font-size:37px;line-height:1.13;margin-top:16px}.intro{font-size:14px;line-height:1.8}.hero-actions{margin-top:24px;align-items:flex-start;flex-direction:column;gap:10px}.module-grid{gap:10px}.module{min-height:170px;padding:16px;border-radius:12px}.module-wide{min-height:140px}.module h2{font-size:13px;margin-top:14px}.module p{font-size:11px}.trust-strip{gap:10px 16px;font-size:10px}}
        @media(prefers-reduced-motion:reduce){*,*::before,*::after{scroll-behavior:auto!important;transition:none!important}}
    </style>
</head>
<body>
    <header class="site-header">
        <div class="header-inner">
            <a href="{{ route('home') }}" class="brand" aria-label="Property Finder Real Estate home">
                <span class="brand-main">PROPERTY FINDER</span>
                <span class="brand-sub">REAL ESTATE</span>
            </a>
            @auth
                <a href="{{ route('dashboard') }}" class="button">Open workspace</a>
            @else
                <a href="{{ route('login') }}" class="button">Sign in</a>
            @endauth
        </div>
    </header>
    <main class="main">
        <div class="hero">
            <section aria-labelledby="hero-title">
                <p class="eyebrow">Property Finder Real Estate · Operations</p>
                <h1 id="hero-title">Your property business, connected.</h1>
                <p class="intro">A unified workspace for customer relationships, property inventory and team operations — built around the way your business works.</p>
                <div class="hero-actions">
                    @auth
                        <a href="{{ route('dashboard') }}" class="button">Go to dashboard <span aria-hidden="true">&nbsp;→</span></a>
                    @else
                        <a href="{{ route('login') }}" class="button">Sign in to continue <span aria-hidden="true">&nbsp;→</span></a>
                    @endauth
                    <span class="secure-note">A single workspace for your operations</span>
                </div>
            </section>
            <section class="module-grid" aria-label="Workspace modules">
                <article class="module">
                    <span class="module-number" aria-hidden="true">01</span>
                    <h2>Customer relationships</h2>
                    <p>Capture enquiries and maintain organized lead records.</p>
                </article>
                <article class="module">
                    <span class="module-number" aria-hidden="true">02</span>
                    <h2>Property inventory</h2>
                    <p>Manage property records and verified listing details.</p>
                </article>
                <article class="module module-wide">
                    <span class="module-number" aria-hidden="true">03</span>
                    <h2>Team operations</h2>
                    <p>Keep employee information and operational workflows in one workspace.</p>
                </article>
            </section>
        </div>
        <div class="trust-strip" aria-label="Workspace capabilities">
            <span>Organized records</span>
            <span>Role-based access</span>
            <span>Connected workflows</span>
        </div>
    </main>
    <footer>&copy; {{ date('Y') }} Property Finder Real Estate. All rights reserved.</footer>
</body>
</html>
