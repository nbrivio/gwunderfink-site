/* Links aus WhatsApp (/a/<ausgabe>) zur Ausgabe-Seite weiterleiten. */
(function(){var m=location.pathname.match(/^\/a\/([\w-]+)\/?$/);if(m){location.replace("/ausgabe.html?id="+encodeURIComponent(m[1])+location.hash);}})();
