// Cloudflare Worker in front of the static assets of _site/.
// Negotiates text/markdown vs text/html for site pages (https://acceptmarkdown.com/).

var SITE = 'https://mathishumbert.com';

// Negotiable pages: normalized path -> Markdown object.
var PAGES = {
  '/': '/index.md',
  '/about': '/about.md',
  '/contact': '/contact.md',
  '/privacy': '/privacy.md',
};

var MARKDOWN_TYPE = 'text/markdown; charset=utf-8';

var NOT_FOUND_MARKDOWN =
  '# 404 Not Found\n\n' +
  'There is no page at this address on mathishumbert.com, the portfolio of ' +
  'Mathis Humbert, creative developer.\n\n' +
  'Try one of these instead:\n\n' +
  '- [Home](' + SITE + '/)\n' +
  '- [About](' + SITE + '/about/)\n' +
  '- [Contact](' + SITE + '/contact/)\n' +
  '- [llms.txt](' + SITE + '/llms.txt)\n' +
  '- [Sitemap](' + SITE + '/sitemap.xml)\n';

var NOT_ACCEPTABLE_TEXT =
  'This resource is available in:\n- text/html\n- text/markdown\n';

function normalizePath(uri) {
  var path = uri.replace(/\/index\.html$/, '/');
  if (path.length > 1 && path.charAt(path.length - 1) === '/') {
    path = path.slice(0, -1);
  }
  return path;
}

function hasExtension(uri) {
  return /\.[^\/]+$/.test(uri);
}

function parseAccept(header) {
  var entries = [];
  var parts = header.split(',');
  for (var i = 0; i < parts.length; i++) {
    var params = parts[i].split(';');
    var type = params[0].trim().toLowerCase();
    if (!type) continue;
    var q = 1;
    for (var j = 1; j < params.length; j++) {
      var kv = params[j].split('=');
      if (kv[0].trim().toLowerCase() === 'q') {
        q = parseFloat(kv[1]);
        if (isNaN(q)) q = 0;
      }
    }
    entries.push({ type: type, q: q, index: i });
  }
  return entries;
}

// Best-matching entry for a media type: exact beats text/* beats */*.
function match(entries, type) {
  var subtypeWildcard = type.split('/')[0] + '/*';
  var best = null;
  var bestSpecificity = -1;
  for (var i = 0; i < entries.length; i++) {
    var e = entries[i];
    var specificity =
      e.type === type ? 2 : e.type === subtypeWildcard ? 1 : e.type === '*/*' ? 0 : -1;
    if (specificity > bestSpecificity) {
      best = e;
      bestSpecificity = specificity;
    }
  }
  return best ? { q: best.q, specificity: bestSpecificity, index: best.index } : null;
}

// Returns 'markdown', 'html' or 'none' (406). HTML is the default.
function negotiate(acceptHeader) {
  if (!acceptHeader || !acceptHeader.trim()) return 'html';
  var entries = parseAccept(acceptHeader);
  var md = match(entries, 'text/markdown');
  var html = match(entries, 'text/html');
  var mdQ = md ? md.q : 0;
  var htmlQ = html ? html.q : 0;
  if (mdQ <= 0 && htmlQ <= 0) return 'none';
  if (mdQ <= 0) return 'html';
  if (htmlQ <= 0) return 'markdown';
  if (mdQ !== htmlQ) return mdQ > htmlQ ? 'markdown' : 'html';
  if (md.specificity !== html.specificity) {
    return md.specificity > html.specificity ? 'markdown' : 'html';
  }
  // Same q and specificity: listed first wins; a shared wildcard means default.
  return md.index < html.index ? 'markdown' : 'html';
}

function textResponse(body, status, contentType) {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
      Vary: 'Accept',
    },
  });
}

function withVaryAccept(response) {
  const negotiated = new Response(response.body, response);
  negotiated.headers.append('Vary', 'Accept');

  return negotiated;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (hasExtension(url.pathname) && !url.pathname.endsWith('/index.html')) {
      return env.ASSETS.fetch(request);
    }

    const choice = negotiate(request.headers.get('Accept'));
    const markdownPath = PAGES[normalizePath(url.pathname)];

    if (choice === 'markdown' && !markdownPath) {
      return textResponse(NOT_FOUND_MARKDOWN, 404, MARKDOWN_TYPE);
    }

    if (choice === 'markdown') {
      const markdownUrl = new URL(markdownPath, url);

      return withVaryAccept(await env.ASSETS.fetch(new Request(markdownUrl, request)));
    }

    if (choice === 'none' && markdownPath) {
      return textResponse(NOT_ACCEPTABLE_TEXT, 406, 'text/plain; charset=utf-8');
    }

    const response = await env.ASSETS.fetch(request);

    if (response.status === 404) {
      const homepage = await env.ASSETS.fetch(new URL('/', url));

      return new Response(homepage.body, { status: 404, headers: homepage.headers });
    }

    return markdownPath ? withVaryAccept(response) : response;
  },
};
