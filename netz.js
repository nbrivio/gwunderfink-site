/* Sicherheitsnetz: der Inhalt bleibt sichtbar, auch wenn die Animationsskripte nicht
   laufen. Es greift nur im Notfall, also wenn body.ready kurz nach dem Laden noch fehlt,
   und laesst die normale Animation damit unberuehrt. Alte Syntax, damit es ueberall laeuft. */
(function(){var d=document,w=window;d.documentElement.className+=" js";
function frei(){try{if(d.body){d.body.classList.add("ready");}
var r=d.querySelectorAll(".reveal");for(var i=0;i<r.length;i++){r[i].classList.add("in");}}catch(e){}}
function pruefen(){try{if(d.body&&d.body.classList.contains("ready")){return;}}catch(e){}frei();}
if(w.addEventListener){w.addEventListener("load",function(){setTimeout(pruefen,800);},false);}
setTimeout(pruefen,4000);})();
