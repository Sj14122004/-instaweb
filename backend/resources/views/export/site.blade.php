{{-- Stand-alone copy of a generated website (downloaded as a ZIP). No scripts, no external files:
     open index.html directly or upload the folder to any web host. --}}
@php
    $c = $content;
    $name = $businessName ?: ($c['hero']['headline'] ?? null) ?: 'Website';
    $services = array_values(array_filter($c['services'] ?? [], fn ($s) => ! empty($s['name'])));
    $contact = array_filter([
        'Phone' => $c['contact']['phone'] ?? null,
        'Email' => $c['contact']['email'] ?? null,
        'Address' => $c['contact']['address'] ?? null,
        'Opening hours' => $c['contact']['opening_hours'] ?? null,
    ]);
@endphp
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{{ ($c['seo']['title'] ?? null) ?: $name }}</title>
@if (! empty($c['seo']['description']))
<meta name="description" content="{{ $c['seo']['description'] }}">
@endif
<style>
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body { margin: 0; color: #1f2937; background: #fafaf9; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; line-height: 1.5; }
  .nav { position: sticky; top: 0; z-index: 10; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px 20px; padding: 16px clamp(16px, 5vw, 64px); background: rgba(250, 250, 249, 0.92); backdrop-filter: blur(8px); border-bottom: 1px solid #e7e5e4; }
  .brand { font-weight: 700; font-size: 18px; color: #111827; }
  .nav nav { display: flex; flex-wrap: wrap; gap: 20px; }
  .nav a { color: #44403c; text-decoration: none; font-size: 15px; }
  .nav a:hover { color: #b45309; }
  .hero { padding: clamp(64px, 12vw, 140px) clamp(16px, 5vw, 64px); text-align: center; background: radial-gradient(circle at 20% 20%, rgba(251, 191, 36, 0.25), transparent 55%), radial-gradient(circle at 80% 80%, rgba(249, 115, 22, 0.18), transparent 55%), #fffbeb; }
  .hero h1 { max-width: 820px; margin: 0 auto; font-size: clamp(32px, 6vw, 56px); line-height: 1.1; color: #111827; }
  .hero p { max-width: 640px; margin: 18px auto 0; font-size: clamp(17px, 2.2vw, 20px); color: #57534e; }
  .city { display: inline-block; margin-top: 22px; padding: 6px 14px; font-size: 14px; border-radius: 999px; color: #92400e; background: rgba(251, 191, 36, 0.2); }
  section.block { max-width: 1000px; margin: 0 auto; padding: 64px clamp(16px, 5vw, 32px); }
  h2 { margin: 0 0 24px; font-size: 30px; color: #111827; }
  .about { margin: 0; font-size: 18px; line-height: 1.7; color: #44403c; white-space: pre-line; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 16px; }
  .card { padding: 20px; border-radius: 14px; background: #fff; border: 1px solid #e7e5e4; }
  .card-top { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
  .card h3 { margin: 0; font-size: 18px; color: #111827; }
  .price { flex: none; font-weight: 600; color: #b45309; }
  .card p { margin: 10px 0 0; color: #57534e; line-height: 1.55; }
  .gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; }
  .gallery a { display: block; aspect-ratio: 4 / 3; overflow: hidden; border-radius: 14px; border: 1px solid #e7e5e4; background: #f5f5f4; }
  .gallery img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 0.3s; }
  .gallery a:hover img { transform: scale(1.04); }
  .contact { margin: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; }
  .contact div { padding: 18px 20px; border-radius: 14px; background: #fff; border: 1px solid #e7e5e4; }
  .contact dt { font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em; color: #78716c; }
  .contact dd { margin: 6px 0 0; font-size: 17px; color: #111827; word-break: break-word; white-space: pre-line; }
  .contact a { color: #b45309; }
  footer { padding: 28px; text-align: center; font-size: 14px; color: #78716c; border-top: 1px solid #e7e5e4; }
</style>
</head>
<body>
<header class="nav">
  <span class="brand">{{ $name }}</span>
  <nav>
    @if (! empty($c['about']['text']))<a href="#about">About</a>@endif
    @if ($services)<a href="#services">Services</a>@endif
    @if ($photos)<a href="#gallery">Gallery</a>@endif
    @if ($contact)<a href="#contact">Contact</a>@endif
  </nav>
</header>

<section class="hero">
  <h1>{{ ($c['hero']['headline'] ?? null) ?: $name }}</h1>
  @if (! empty($c['hero']['subheadline']))
  <p>{{ $c['hero']['subheadline'] }}</p>
  @endif
  @if ($city)
  <span class="city">{{ $city }}</span>
  @endif
</section>

@if (! empty($c['about']['text']))
<section id="about" class="block">
  <h2>About us</h2>
  <p class="about">{{ $c['about']['text'] }}</p>
</section>
@endif

@if ($services)
<section id="services" class="block">
  <h2>Our services</h2>
  <div class="grid">
    @foreach ($services as $s)
    <article class="card">
      <div class="card-top">
        <h3>{{ $s['name'] }}</h3>
        @if (isset($s['price']) && $s['price'] !== '')
        <span class="price">{{ $s['price'] }}</span>
        @endif
      </div>
      @if (! empty($s['description']))
      <p>{{ $s['description'] }}</p>
      @endif
    </article>
    @endforeach
  </div>
</section>
@endif

@if ($photos)
<section id="gallery" class="block">
  <h2>Gallery</h2>
  <div class="gallery">
    @foreach ($photos as $path)
    <a href="{{ $path }}" target="_blank" rel="noopener"><img src="{{ $path }}" alt="{{ $name }} photo" loading="lazy"></a>
    @endforeach
  </div>
</section>
@endif

@if ($contact)
<section id="contact" class="block">
  <h2>Contact</h2>
  <dl class="contact">
    @foreach ($contact as $label => $value)
    <div>
      <dt>{{ $label }}</dt>
      <dd>
        @if ($label === 'Phone')
        <a href="tel:{{ preg_replace('/[^\d+]/', '', $value) }}">{{ $value }}</a>
        @elseif ($label === 'Email')
        <a href="mailto:{{ $value }}">{{ $value }}</a>
        @else
        {{ $value }}
        @endif
      </dd>
    </div>
    @endforeach
  </dl>
</section>
@endif

<footer>&copy; {{ date('Y') }} {{ $name }}</footer>
</body>
</html>
