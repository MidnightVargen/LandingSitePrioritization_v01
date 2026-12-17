(function(){
"use strict";
var M=window.MODEL, S=window.SITES;
M.pillars.forEach(function(p){ if(p.name==="Infrastructure Gap") p.name="Infrastructure (Gap)"; });
M.vars.forEach(function(v){ if(v.pillar==="Infrastructure Gap") v.pillar="Infrastructure (Gap)"; });
var PCOL={"Economic / Commercial":"#1565C0","Infrastructure (Gap)":"#EF6C00","Administrative Capacity":"#6A1B9A","Health & Social":"#F9A825","Illegal Fishing":"#C62828"};
var TIERS=[["Tier 1 (Top 5%)","#1b5e20"],["Tier 2 (Top 15%)","#7cb342"],["Tier 3 (Top 30%)","#fdd835"],["Tier 4 (Lower ranked)","#9e9e9e"]];
var CCOL={"Kenya":"#e53935","Tanzania":"#1e88e5","Uganda":"#43a047"};
var $=function(id){return document.getElementById(id)};
var DEF=JSON.parse(JSON.stringify(M));
var state=JSON.parse(JSON.stringify(M)); // editable weights / variables

// ---------- map ----------
var map=L.map("map",{preferCanvas:true}).setView([-1.0,33.0],7);
var base={
 "OpenStreetMap":L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"&copy; <a href=\"https://www.openstreetmap.org/copyright\">OpenStreetMap</a> contributors"}),
 "Satellite":L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",{maxZoom:18,attribution:"Tiles &copy; Esri"})
};
base["OpenStreetMap"].addTo(map); L.control.layers(base,null,{position:"topleft"}).addTo(map);
L.control.scale({metric:true,imperial:false,position:"bottomright"}).addTo(map);
var layer=L.layerGroup().addTo(map), markers={};

// ---------- Fish Breeding Areas overlay ----------
var FBA = window.FBA_POINTS || [];
var fbaLayer = L.layerGroup().addTo(map);
var fbaIcon = L.divIcon({
  className: "fba-marker-icon",
  iconSize: [24, 24],
  iconAnchor: [12, 12],
  popupAnchor: [0, -12],
  html: '<img src="assets/fba-icon.png" width="24" height="24" alt="Fish Breeding Area">'
});
var _fbaShownCount = 0;
var _lastLegend = null;

function escHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fbaPopup(f) {
  return '<div class="fba-pop">' +
    '<span class="fba-badge">Fish Breeding Area</span>' +
    '<h3>' + escHtml(f.name || "Unnamed area") + '</h3>' +
    '<table>' +
      '<tr><td>Country</td><td>' + escHtml(f.country || "\u2014") + '</td></tr>' +
      '<tr><td>Admin 1</td><td>' + escHtml(f.admin1 || "\u2014") + '</td></tr>' +
      '<tr><td>Admin 2</td><td>' + escHtml(f.admin2 || "\u2014") + '</td></tr>' +
      (f.waterBody ? '<tr><td>Water body</td><td>' + escHtml(f.waterBody) + '</td></tr>' : '') +
    '</table>' +
    '<div class="fba-coords">' + f.lat.toFixed(4) + ', ' + f.lon.toFixed(4) + '</div>' +
  '</div>';
}

function setAllFBACountriesOn() {
  document.querySelectorAll(".fba-cbtn").forEach(function(btn) {
    btn.classList.add("active");
    btn.setAttribute("aria-pressed", "true");
    var chk = btn.querySelector(".fba-chk");
    if (chk) chk.textContent = "✓";
  });
}

function initFBAControls() {
  var btnsEl = $("fbaCountryBtns");
  if (!btnsEl) return;
  var counts = {};
  FBA.forEach(function(f) { counts[f.country] = (counts[f.country] || 0) + 1; });
  var countries = Object.keys(counts).sort();
  btnsEl.innerHTML = countries.map(function(c) {
    return '<button type="button" class="fba-cbtn active" data-country="' + escHtml(c) + '" aria-pressed="true">' +
      '<span class="fba-chk" aria-hidden="true">✓</span>' +
      '<span>' + escHtml(c) + '</span>' +
      '<span class="fba-cnt">(' + counts[c] + ')</span>' +
    '</button>';
  }).join("");

  $("toggleFBA").onchange = function() {
    if (this.checked) {
      setAllFBACountriesOn();
      $("fbaCountryWrap").style.display = "block";
    } else {
      $("fbaCountryWrap").style.display = "none";
    }
    updateFBA();
  };

  btnsEl.querySelectorAll(".fba-cbtn").forEach(function(btn) {
    btn.onclick = function() {
      var next = !btn.classList.contains("active");
      btn.classList.toggle("active", next);
      btn.setAttribute("aria-pressed", next ? "true" : "false");
      var chk = btn.querySelector(".fba-chk");
      if (chk) chk.textContent = next ? "✓" : "";
      updateFBA();
    };
  });
}

function updateFBA() {
  fbaLayer.clearLayers();
  _fbaShownCount = 0;
  var on = $("toggleFBA") && $("toggleFBA").checked && !otherLayersHidden();
  if (!on) {
    if ($("fbaCount")) $("fbaCount").textContent = "";
    if (_lastLegend) legend(_lastLegend.mode, _lastLegend.max);
    return;
  }
  var sel = {};
  document.querySelectorAll(".fba-cbtn.active").forEach(function(btn) {
    sel[btn.dataset.country] = true;
  });
  FBA.forEach(function(f) {
    if (!sel[f.country]) return;
    _fbaShownCount++;
    var m = L.marker([f.lat, f.lon], { icon: fbaIcon });
    m.bindTooltip(f.name + " (Fish Breeding Area)");
    m.on("click", function(ev) {
      L.DomEvent.stopPropagation(ev);
      if (measuring) { addMeasurePt(m.getLatLng()); return; }
      m.bindPopup(fbaPopup(f), { maxWidth: 280 }).openPopup();
    });
    m.addTo(fbaLayer);
  });
  if ($("fbaCount")) {
    $("fbaCount").textContent = _fbaShownCount + " of " + FBA.length + " mapped areas shown";
  }
  if (_lastLegend) legend(_lastLegend.mode, _lastLegend.max);
}


// ---------- distance measurement tool ----------
var measuring=false, mPts=[], mLayer=L.layerGroup().addTo(map), mHover=L.polyline([],{color:"#c62828",weight:2,dashArray:"4,4",opacity:0.75,interactive:false}).addTo(map), mBtn=null, mBox=null, mReadout=null;
function fmtDist(m){ return m>=1000?(m/1000).toFixed(2)+" km":Math.round(m)+" m"; }
function totalDist(pts){ var d=0; for(var i=1;i<pts.length;i++) d+=pts[i-1].distanceTo(pts[i]); return d; }
function redrawMeasure(){
  mLayer.clearLayers();
  mHover.setLatLngs([]);
  if(mPts.length>1) L.polyline(mPts,{color:"#c62828",weight:3,dashArray:"6,6",interactive:false}).addTo(mLayer);
  mPts.forEach(function(pt){ L.circleMarker(pt,{radius:4,color:"#c62828",weight:2,fillColor:"#fff",fillOpacity:1,interactive:false}).addTo(mLayer); });
  if(mReadout) mReadout.textContent=mPts.length?"Distance: "+fmtDist(totalDist(mPts))+" ("+mPts.length+" pt"+(mPts.length>1?"s":"")+")":"Click map or landing sites to measure";
}
function addMeasurePt(latlng){ mPts.push(latlng); redrawMeasure(); }
function clearMeasure(){ mPts=[]; redrawMeasure(); }
function setMeasuring(on){
  measuring=on;
  map.getContainer().style.cursor=on?"crosshair":"";
  if(mBtn){ mBtn.style.background=on?"#e8f5e9":"#fff"; mBtn.style.color=on?"#1b5e20":"#333"; }
  if(mBox) mBox.style.display=on?"inline-flex":"none";
  if(!on) clearMeasure();
}
var MeasureCtrl=L.Control.extend({
  options:{position:"topleft"},
  onAdd:function(){
    var wrap=L.DomUtil.create("div","leaflet-control");
    wrap.style.cssText="display:flex;align-items:center;gap:6px;";
    var bar=L.DomUtil.create("div","leaflet-bar",wrap);
    mBtn=L.DomUtil.create("a","",bar);
    mBtn.href="#"; mBtn.title="Measure distance (click map or landing sites)";
    mBtn.style.cssText="width:30px;height:30px;display:flex;align-items:center;justify-content:center;color:#333;background:#fff;";
    mBtn.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2"/><path d="m11.5 9.5 2-2"/><path d="m8.5 6.5 2-2"/><path d="m17.5 15.5 2-2"/></svg>';
    mBox=L.DomUtil.create("div","",wrap);
    mBox.style.cssText="display:none;align-items:center;gap:8px;background:#fff;padding:5px 10px;border-radius:4px;box-shadow:0 1px 5px rgba(0,0,0,.35);font:12px/1.3 system-ui,sans-serif;color:#222;white-space:nowrap;";
    mReadout=L.DomUtil.create("span","",mBox);
    mReadout.style.fontWeight="600";
    var clr=L.DomUtil.create("a","",mBox); clr.href="#"; clr.textContent="Clear"; clr.style.color="#1565C0";
    var ext=L.DomUtil.create("a","",mBox); ext.href="#"; ext.textContent="Exit"; ext.style.color="#c62828";
    L.DomEvent.disableClickPropagation(wrap);
    mBtn.onclick=function(e){ L.DomEvent.preventDefault(e); setMeasuring(!measuring); };
    clr.onclick=function(e){ L.DomEvent.preventDefault(e); clearMeasure(); };
    ext.onclick=function(e){ L.DomEvent.preventDefault(e); setMeasuring(false); };
    return wrap;
  }
});
map.addControl(new MeasureCtrl());
map.on("click",function(e){ if(measuring) addMeasurePt(e.latlng); });
map.on("mousemove",function(e){
  if(!measuring||!mPts.length) return;
  mHover.setLatLngs([mPts[mPts.length-1],e.latlng]);
  if(mReadout) mReadout.textContent="Distance: "+fmtDist(totalDist(mPts.concat([e.latlng])))+" ("+mPts.length+" pt"+(mPts.length>1?"s":"")+")";
});
document.addEventListener("keydown",function(e){ if(e.key==="Escape"&&measuring) setMeasuring(false); });

// Inject "Filter tier" dropdown into the top-right map control box beside Colour by / Size by
(function(){
  if($("fTier")) return;
  var sb=$("sizeBy");
  if(!sb||!sb.parentNode||!sb.parentNode.parentNode) return;
  var p=sb.parentNode, wrap=p.cloneNode(true), sel=wrap.querySelector("select");
  if(!sel) return;
  sel.id="fTier";
  sel.innerHTML='<option value="all">(All tiers)</option>'+
    '<option value="0">Tier 1 (Top 5%)</option>'+
    '<option value="1">Tier 2 (Top 15%)</option>'+
    '<option value="2">Tier 3 (Top 30%)</option>'+
    '<option value="3">Tier 4 (Lower ranked)</option>'+
    '<option value="0,1">Tier 1 &amp; 2 (Top 15%)</option>'+
    '<option value="0,1,2">Tier 1&ndash;3 (Top 30%)</option>';
  if(p.tagName==="LABEL"){
    wrap.innerHTML="Filter tier ";
    wrap.appendChild(sel);
  } else {
    var lbl=wrap.querySelector("label");
    if(lbl){ lbl.textContent="Filter tier"; lbl.setAttribute("for","fTier"); }
  }
  p.parentNode.appendChild(wrap);
})();

// ---------- controls ----------
function fillSelect(id,vals){ $(id).innerHTML='<option value="all">(All)</option>'+vals.map(function(v){return '<option>'+v+'</option>'}).join(""); }
fillSelect("fCountry",["Kenya","Tanzania","Uganda"]);


function styleDir(el){
  var hi=el.value==="higher";
  el.style.setProperty("background-color",hi?"#e8f5e9":"#ffebee","important");
  el.style.setProperty("color",hi?"#1b5e20":"#b71c1c","important");
  el.style.setProperty("border-color",hi?"#a5d6a7":"#ef9a9a","important");
}

function ensureVarCtrls(){
  if($("varCtrlBar")) return;
  var vl=$("varList");
  if(!vl||!vl.parentNode) return;
  var bar=document.createElement("div");
  bar.id="varCtrlBar";
  bar.style.cssText="display:flex;gap:8px;margin:8px 0 10px;";
  var clr=document.createElement("button");
  clr.type="button"; clr.id="clearVarsBtn"; clr.textContent="Clear all";
  clr.style.cssText="flex:1;padding:6px 10px;border:1px solid #ccc;border-radius:4px;background:#f5f5f5;color:#222;font:600 12px/1.2 system-ui,sans-serif;cursor:pointer;";
  var rst=document.createElement("button");
  rst.type="button"; rst.id="resetVarsBtn"; rst.textContent="Reset to defaults";
  rst.style.cssText="flex:1;padding:6px 10px;border:1px solid #2e7d32;border-radius:4px;background:#2e7d32;color:#fff;font:600 12px/1.2 system-ui,sans-serif;cursor:pointer;";
  clr.onclick=function(){ state.vars.forEach(function(v){v.include=false;}); buildVars(); update(); };
  rst.onclick=function(){ state.vars=JSON.parse(JSON.stringify(DEF.vars)); buildVars(); update(); };
  bar.appendChild(clr); bar.appendChild(rst);
  vl.parentNode.insertBefore(bar,vl);
}

function buildWeights(){
  $("pillarList").innerHTML=state.pillars.map(function(p,i){
    return '<div class="prow" style="border-color:'+PCOL[p.name]+'"><div class="ph"><span>'+p.name+'</span><span id="pw'+i+'">'+p.weight.toFixed(2)+'</span></div>'+
    '<input type="range" min="0" max="1" step="0.05" value="'+p.weight+'" data-i="'+i+'" class="pslider"><small id="pe'+i+'"></small></div>';}).join("");
  document.querySelectorAll(".pslider").forEach(function(el){ el.oninput=function(){ state.pillars[+el.dataset.i].weight=+el.value; $("pw"+el.dataset.i).textContent=(+el.value).toFixed(2); update(); }; });
}
function buildVars(){
  ensureVarCtrls();
  var h="";
  state.pillars.forEach(function(p){
    var isYel=(p.name==="Health & Social");
    var btnCss="padding:2px 6px;font:600 10px/1.2 system-ui,sans-serif;border-radius:3px;cursor:pointer;color:inherit;"+
      (isYel?"background:rgba(0,0,0,0.1);border:1px solid rgba(62,47,0,0.35);":"background:rgba(255,255,255,0.2);border:1px solid rgba(255,255,255,0.45);");
    h+='<div class="vgroup" style="display:flex;align-items:center;justify-content:space-between;gap:6px;background:'+PCOL[p.name]+';'+(isYel?'color:#3e2f00;':'')+'">'+
      '<span>'+p.name+'</span>'+
      '<span style="display:inline-flex;gap:4px;flex-shrink:0;">'+
        '<button type="button" class="vp-clear" data-pillar="'+p.name+'" title="Clear all variables under '+p.name+'" style="'+btnCss+'">Clear</button>'+
        '<button type="button" class="vp-reset" data-pillar="'+p.name+'" title="Reset variables under '+p.name+' to defaults" style="'+btnCss+'">Reset</button>'+
      '</span></div>';
    state.vars.forEach(function(v,i){ if(v.pillar!==p.name) return;
      h+='<div class="vrow'+(v.include?'':' off')+'"><input type="checkbox" data-i="'+i+'" class="vinc"'+(v.include?' checked':'')+'><span title="'+v.num+'">'+v.name+' ('+v.num+')</span>'+
      '<select data-i="'+i+'" class="vdir"><option value="higher" style="background:#e8f5e9;color:#1b5e20"'+(v.dir==="higher"?' selected':'')+'>Higher +</option><option value="lower" style="background:#ffebee;color:#b71c1c"'+(v.dir==="lower"?' selected':'')+'>Lower &minus;</option></select>'+
      '<input type="number" min="0" step="0.25" value="'+v.weight+'" data-i="'+i+'" class="vw"></div>'; });
  });
  $("varList").innerHTML=h;
  document.querySelectorAll(".vp-clear").forEach(function(b){b.onclick=function(){var p=b.dataset.pillar;state.vars.forEach(function(v){if(v.pillar===p)v.include=false;});buildVars();update();};});
  document.querySelectorAll(".vp-reset").forEach(function(b){b.onclick=function(){var p=b.dataset.pillar;state.vars.forEach(function(v,idx){if(v.pillar===p)state.vars[idx]=JSON.parse(JSON.stringify(DEF.vars[idx]));});buildVars();update();};});
  document.querySelectorAll(".vinc").forEach(function(e){e.onchange=function(){state.vars[+e.dataset.i].include=e.checked;e.parentNode.classList.toggle("off",!e.checked);update();}});
  document.querySelectorAll(".vdir").forEach(function(e){styleDir(e);e.onchange=function(){state.vars[+e.dataset.i].dir=e.value;styleDir(e);update();};});
  document.querySelectorAll(".vw").forEach(function(e){e.oninput=function(){state.vars[+e.dataset.i].weight=Math.max(0,+e.value||0);update();}});
}
document.querySelectorAll(".tab").forEach(function(t){ t.onclick=function(){
  document.querySelectorAll(".tab").forEach(function(x){x.classList.remove("active")}); document.querySelectorAll(".panel").forEach(function(x){x.classList.remove("active")});
  t.classList.add("active"); $("tab-"+t.dataset.tab).classList.add("active"); }; });
["fCountry","fAgents"].forEach(function(id){ $(id).onchange=function(){window._fit=true;update();}; });
if($("toggleSites")){
  $("toggleSites").onchange=function(){
    if($("sitesFilterWrap")) $("sitesFilterWrap").style.display=this.checked?"block":"none";
    update();
  };
}
["colorBy","sizeBy"].forEach(function(id){ $(id).onchange=update; });
if($("fTier")) $("fTier").onchange=update;
$("fBoats").oninput=function(){ $("boatsVal").textContent=this.value; update(); };
$("resetBtn").onclick=function(){ ["fCountry","fAgents"].forEach(function(id){$(id).value="all"}); if($("fTier")) $("fTier").value="all"; $("fBoats").value=0; $("boatsVal").textContent=0; if($("toggleSites")){ $("toggleSites").checked=true; if($("sitesFilterWrap")) $("sitesFilterWrap").style.display="block"; } if($("toggleFBA")){ $("toggleFBA").checked=false; $("fbaCountryWrap").style.display="none"; setAllFBACountriesOn(); updateFBA(); } window._fit=true; update(); };
$("resetW").onclick=function(){ state.pillars=JSON.parse(JSON.stringify(DEF.pillars)); buildWeights(); update(); };

// ---------- scoring (mirrors the Excel model) ----------
function filtered(){
  var c=$("fCountry").value,a=$("fAgents").value,b=+$("fBoats").value;
  return S.filter(function(s){
    if(c!=="all"&&s["#4"]!==c) return false;
    if(a!=="all"&&String(s["#69"]||0)!==a) return false;
    if((s["#87"]||0)<b) return false;
    return true; });
}
function tierMatch(s,tVal){
  if(!tVal||tVal==="all") return true;
  return tVal.split(",").indexOf(String(s._tier))>=0;
}
function pctrank(sorted,x){ var n=sorted.length; if(n<2) return 1; var lo=0,hi=n; while(lo<hi){var mid=(lo+hi)>>1; if(sorted[mid]<x) lo=mid+1; else hi=mid;} return Math.floor(lo/(n-1)*1000+1e-9)/1000; }  // Excel PERCENTRANK.INC truncates to 3 digits
function score(sites){
  var act=state.vars.filter(function(v){return v.include});
  var pw={}, sw={}; state.pillars.forEach(function(p){pw[p.name]=p.weight; sw[p.name]=0;});
  act.forEach(function(v){sw[v.pillar]+=v.weight;});
  var tot=0; state.pillars.forEach(function(p){ if(sw[p.name]>0) tot+=p.weight; });
  var eff=state.pillars.map(function(p){return tot>0&&sw[p.name]>0?p.weight/tot:0;});
  state.pillars.forEach(function(p,i){ var e=$("pe"+i); if(e) e.textContent="Effective weight: "+(eff[i]*100).toFixed(1)+"%"; });
  var sorted={};
  act.forEach(function(v){ sorted[v.num]=sites.map(function(s){return s[v.num]}).filter(function(x){return typeof x==="number"}).sort(function(a,b){return a-b}); });
  sites.forEach(function(s){
    var total=0; s._p={}; s._v={};
    state.pillars.forEach(function(p,pi){ var ps=0;
      act.forEach(function(v){ if(v.pillar!==p.name||sw[p.name]<=0) return;
        var x=s[v.num], pc=(typeof x==="number")?pctrank(sorted[v.num],x):null;
        if(pc!==null&&v.dir==="lower") pc=1-pc; if(pc===null) pc=0;
        s._v[v.num]=pc;
        ps+=(v.weight/sw[p.name])*pc; });
      s._p[p.name]=eff[pi]>0?ps:0; total+=eff[pi]*ps; });
    s._score=total; });
  var ord=sites.slice().sort(function(a,b){return b._score-a._score});
  ord.forEach(function(s,i){ s._rank=(i>0&&s._score===ord[i-1]._score)?ord[i-1]._rank:i+1; });
  var n=sites.length;
  sites.forEach(function(s){
    if(!(s._score>0)){ s._tier=3; return; }
    s._tier=s._rank<=Math.max(1,Math.round(n*0.05))?0:s._rank<=Math.max(2,Math.round(n*0.15))?1:s._rank<=Math.max(3,Math.round(n*0.30))?2:3;
  });
  return {ord:ord,act:act};
}
function ramp(t){ // 0..1 -> light yellow to dark green
  var c=[[255,255,178],[199,233,180],[127,205,187],[44,127,184],[37,52,148]], k=Math.min(3.999,t*4), i=Math.floor(k), f=k-i;
  var r=c[i].map(function(v,j){return Math.round(v+(c[i+1][j]-v)*f)}); return "rgb("+r.join(",")+")"; }
function colorOf(s,mode,max){
  if(mode==="tier") return TIERS[s._tier][1];
  if(mode==="score") return ramp(max>0?s._score/max:0);
  if(mode==="country") return CCOL[s["#4"]]||"#555";
  return s["#69"]===1?"#2e7d32":"#bdbdbd"; }
function radiusOf(s,mode,maxB,maxS){
  if(mode==="boats") return 4+10*Math.sqrt((s["#87"]||0)/(maxB||1));
  if(mode==="score") return 4+10*(maxS>0?s._score/maxS:0);
  return 6; }

function popup(s){
  var rows=state.pillars.map(function(p){ var v=s._p[p.name]||0;
    return '<tr class="prow-click" data-pillar="'+p.name+'" title="Click to inspect '+p.name+' indicators" style="cursor:pointer;"><td>'+p.name+' <span style="color:#666;font-size:10px">&#9656;</span></td><td><span class="bar"><i style="width:'+(v*100)+'%;background:'+PCOL[p.name]+'"></i></span> '+v.toFixed(2)+'</td></tr>'; }).join("");
  var qn={o:"Original survey coordinates",r:"Reviewed estimate (GPS file)",u:"Unverified placeholder &mdash; location uncertain"}[s.q];
  return '<div class="pop" data-id="'+s["#1"]+'" style="position:relative;min-height:225px;"><h3>'+(s["#14"]||"Unnamed site")+'</h3>'+
   '<div>'+[s["#13"],s["#8"],s["#5"],s["#4"]].filter(Boolean).join(", ")+'</div>'+
   '<p style="margin:5px 0"><b>Rank '+s._rank+'</b> of '+_n+' &middot; score <b>'+s._score.toFixed(3)+'</b> &middot; '+TIERS[s._tier][0]+'</p>'+
   '<table>'+rows+'</table>'+
   '<p style="margin:5px 0 0;font-size:11px">ID '+s["#1"]+' &middot; Agents buy fish (#69): <b>'+(s["#69"]===1?"Yes":"No")+'</b> &middot; Boats: '+(s["#87"]!=null?s["#87"]:"n/a")+'<br>Coordinates: '+qn+'</p>'+
   '<div class="subpop" style="display:none;position:absolute;top:0;left:0;right:0;bottom:0;background:#fff;border:1px solid #ccc;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.25);z-index:10;flex-direction:column;overflow:hidden;">'+
     '<div class="subpop-head" style="display:flex;align-items:center;justify-content:space-between;padding:6px 10px;font-weight:600;font-size:12px;">'+
       '<span class="subpop-title"></span>'+
       '<button type="button" class="subpop-close" title="Back to site summary" style="background:none;border:none;color:inherit;font-size:17px;line-height:1;cursor:pointer;padding:0 2px;">&times;</button>'+
     '</div>'+
     '<div class="subpop-body" style="padding:6px 8px;overflow-y:auto;flex:1;font-size:11px;"></div>'+
   '</div></div>'; }

map.on("popupopen",function(ev){
  var el=ev.popup.getElement();
  if(!el) return;
  var pop=el.querySelector(".pop");
  if(!pop) return;
  var siteId=pop.getAttribute("data-id");
  var s=S.filter(function(x){return String(x["#1"])===siteId;})[0];
  var sub=pop.querySelector(".subpop"), titleEl=pop.querySelector(".subpop-title"), headEl=pop.querySelector(".subpop-head"), bodyEl=pop.querySelector(".subpop-body"), closeBtn=pop.querySelector(".subpop-close");
  if(!s||!sub) return;
  pop.querySelectorAll(".prow-click").forEach(function(tr){
    tr.onclick=function(e){
      L.DomEvent.stopPropagation(e);
      var pname=tr.getAttribute("data-pillar");
      var pscore=(s._p&&s._p[pname]!=null)?s._p[pname]:0;
      titleEl.textContent=pname+" ("+pscore.toFixed(2)+")";
      headEl.style.background=PCOL[pname]||"#333";
      headEl.style.color=(pname==="Health & Social")?"#3e2f00":"#fff";
      var vrows=state.vars.filter(function(v){return v.pillar===pname;}).map(function(v){
        var raw=s[v.num];
        var disp=(raw==null||raw==="")?"&mdash;":(typeof raw==="number"&&raw%1!==0?raw.toFixed(2):raw);
        var sc=v.include&&s._v&&s._v[v.num]!=null?s._v[v.num].toFixed(2):'<span style="color:#999;font-style:italic">off</span>';
        var dirBadge=v.dir==="lower"?'<span style="color:#b71c1c" title="Lower = higher priority">&minus;</span>':'<span style="color:#1b5e20" title="Higher = higher priority">+</span>';
        return '<tr style="border-bottom:1px solid #eee;'+(v.include?'':'color:#888;')+'">'+
          '<td style="padding:3px 4px;">'+v.name+' <span style="color:#777">('+v.num+')</span></td>'+
          '<td style="padding:3px 4px;text-align:right;font-weight:600;white-space:nowrap;">'+disp+'</td>'+
          '<td style="padding:3px 4px;text-align:right;white-space:nowrap;">'+dirBadge+' '+sc+'</td>'+
        '</tr>';
      }).join("");
      bodyEl.innerHTML='<table style="width:100%;border-collapse:collapse;">'+
        '<thead><tr style="border-bottom:1px solid #ccc;color:#555;font-size:10px;"><th style="text-align:left;padding:2px 4px;">Indicator</th><th style="text-align:right;padding:2px 4px;">Value</th><th style="text-align:right;padding:2px 4px;">Score</th></tr></thead>'+
        '<tbody>'+vrows+'</tbody></table>';
      sub.style.display="flex";
    };
  });
  if(closeBtn){
    closeBtn.onclick=function(e){
      L.DomEvent.stopPropagation(e);
      sub.style.display="none";
    };
  }
});

var _n=0, shown=[];
function legend(mode,max){
  _lastLegend={mode:mode,max:max};
  var hideOther=otherLayersHidden();
  var sitesOn=(!$("toggleSites")||$("toggleSites").checked)&&!hideOther;
  var fbaOn=$("toggleFBA")&&$("toggleFBA").checked&&!hideOther;
  var h="";
  if(sitesOn){
    h+="<b>"+{tier:"Priority tier",score:"Priority score",country:"Country",agents:"Agents buy fish (#69)"}[mode]+"</b>";
    if(mode==="tier") TIERS.forEach(function(t){h+='<div><i style="background:'+t[1]+'"></i>'+t[0]+'</div>';});
    else if(mode==="score") h+='<div><i style="background:'+ramp(0)+'"></i>low &nbsp;<i style="background:'+ramp(.5)+'"></i>&nbsp;<i style="background:'+ramp(1)+'"></i>high ('+max.toFixed(2)+')</div>';
    else if(mode==="country") Object.keys(CCOL).forEach(function(k){h+='<div><i style="background:'+CCOL[k]+'"></i>'+k+'</div>';});
    else h+='<div><i style="background:#2e7d32"></i>Yes</div><div><i style="background:#bdbdbd"></i>No</div>';
  }
  if(fbaOn){
    h+='<div'+(sitesOn?' class="leg-sep"':'')+'><img src="assets/fba-icon.png" class="fba-leg-img" alt="" aria-hidden="true">Fish Breeding Area ('+_fbaShownCount+')</div>';
  }
  if(_auditMode){
    var sfEl=$("verifyStatusFilter");
    var sfLabel=sfEl&&sfEl.selectedIndex>=0?sfEl.options[sfEl.selectedIndex].text:"Filtered sites";
    h+='<div'+((sitesOn||fbaOn)?' class="leg-sep"':'')+'><b>Site Audit Mode ('+_verifyFiltered.length.toLocaleString()+')</b></div>';
    h+='<div style="font-size:11px;color:#4a5d48;margin-bottom:3px">'+escHtml(sfLabel)+'</div>';
    h+='<div><i style="background:#2e7d32"></i>Good</div>';
    h+='<div><i style="background:#ef6c00"></i>Fair &ndash; Shared Shore Point</div>';
    h+='<div><i style="background:#c62828"></i>Poor (Needs Correction)</div>';
  }
  if(_verifySelected){
    var vcol=verifyStatusColor(_verifySelected.status);
    h+='<div'+((sitesOn||fbaOn||_auditMode)?' class="leg-sep"':'')+'><b>Selected Site (#'+_verifySelected.id+')</b></div>';
    h+='<div><i style="background:'+vcol+';border:2px solid #fff;box-shadow:0 0 0 1px #222"></i>Source location (Cols K, L)</div>';
    if(_verifyHasNearestShown){
      h+='<div><i style="background:#1565C0;border:2px solid #fff;box-shadow:0 0 0 1px #1565C0;border-radius:2px"></i>Nearest shoreline (Cols X, Y)</div>';
    }
  }
  $("legend").style.display=h?"":"none";
  $("legend").innerHTML=h; }

function update(){
  var sites=filtered(); _n=sites.length; var res=score(sites);
  var tVal=$("fTier")?$("fTier").value:"all";
  var visSites=sites.filter(function(s){return tierMatch(s,tVal);});
  shown=res.ord.filter(function(s){return tierMatch(s,tVal);});
  var mode=$("colorBy").value, sizeMode=$("sizeBy").value;
  var maxS=0,maxB=0; sites.forEach(function(s){ if(s._score>maxS) maxS=s._score; if((s["#87"]||0)>maxB) maxB=s["#87"]; });
  layer.clearLayers(); markers={};
  var pts=[];
  var hideOther=otherLayersHidden();
  var sitesOn=(!$("toggleSites")||$("toggleSites").checked)&&!hideOther;
  var mt=document.querySelector(".maptools");
  if(mt) mt.style.display=hideOther?"none":"flex";
  if(sitesOn){
    visSites.forEach(function(s){
      if(typeof s["#85"]!=="number"||typeof s["#86"]!=="number") return;
      var col=colorOf(s,mode,maxS);
      var m=L.circleMarker([s["#85"],s["#86"]],{radius:radiusOf(s,sizeMode,maxB,maxS),color:"#222",weight:1,fillColor:col,fillOpacity:0.85});
      m.bindTooltip((s["#14"]||"Site")+" (rank "+s._rank+")");
      m.on("click",function(ev){
        L.DomEvent.stopPropagation(ev);
        if(measuring){ addMeasurePt(m.getLatLng()); return; }
        m.bindPopup(function(){return popup(s)},{maxWidth:360}).openPopup();
      });
      m.addTo(layer); markers[s["#1"]]=m; pts.push([s["#85"],s["#86"]]); });
  }
  legend(mode,maxS);
  // KPIs
  $("kpiN").textContent=visSites.length.toLocaleString();
  $("kpiAgents").textContent=visSites.length?Math.round(100*visSites.filter(function(s){return s["#69"]===1}).length/visSites.length)+"%":"0%";
  $("kpiT1").textContent=visSites.filter(function(s){return s._tier===0}).length;
  $("kpiCrit").textContent=res.act.length;
  // table
  var rows=shown.slice(0,200).map(function(s){ var t=TIERS[s._tier];
    return '<tr data-id="'+s["#1"]+'"><td>'+s._rank+'</td><td>'+(s["#14"]||"")+'<br><small>'+(s["#8"]||"")+'</small></td><td>'+(s["#4"]||"")+'</td><td>'+s._score.toFixed(3)+'</td><td><span class="tier" style="background:'+t[1]+(s._tier===2?';color:#333':'')+'">T'+(s._tier+1)+'</span></td></tr>'; }).join("");
  document.querySelector("#rankTable tbody").innerHTML=rows;
  $("more").textContent=shown.length>200?"Showing top 200 of "+shown.length+" sites. Use Export CSV for the full list.":(shown.length?"":"No sites match the current filters.");
  document.querySelectorAll("#rankTable tbody tr").forEach(function(tr){ tr.onclick=function(){ var m=markers[tr.dataset.id]; if(m){ map.setView(m.getLatLng(),Math.max(map.getZoom(),11)); m.bindPopup(function(){return popup(shown.filter(function(x){return String(x["#1"])===tr.dataset.id})[0])},{maxWidth:360}).openPopup(); } }; });
  if(window._fit!==false&&pts.length){ map.fitBounds(L.latLngBounds(pts).pad(0.1)); window._fit=false; }
}

$("csvBtn").onclick=function(){
  var head=["Rank","Tier","Site ID","Landing site","Village","District","Region","Country","Latitude","Longitude","Coordinate quality","Agents buy fish (#69)","Boats (#87)","Score"].concat(state.pillars.map(function(p){return p.name}));
  var qn={o:"Original",r:"Reviewed estimate",u:"Unverified placeholder"};
  var lines=[head].concat(shown.map(function(s){ return [s._rank,TIERS[s._tier][0],s["#1"],s["#14"],s["#13"],s["#8"],s["#5"],s["#4"],s["#85"],s["#86"],qn[s.q],s["#69"]===1?"Yes":"No",s["#87"],s._score.toFixed(4)].concat(state.pillars.map(function(p){return (s._p[p.name]||0).toFixed(4)})); }));
  var csv=lines.map(function(r){return r.map(function(v){v=(v==null?"":String(v)); return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;}).join(",");}).join("\n");
  var a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"})); a.download="landing_site_ranking.csv"; a.click(); };


// ---------- Site Audit (LandingSite_Audit v05) ----------
var AUDIT = (window.SITE_AUDIT || []).slice().sort(function(a, b) { return a.id - b.id; });
var auditBulkLayer = L.layerGroup().addTo(map);
var verifyLayer = L.layerGroup().addTo(map);
var _verifyFiltered = AUDIT.slice();
var _verifySelected = null;
var _verifyHasNearestShown = false;
var _auditMode = false;
var _prevHideOther = false;

function renderAuditBulkLayer(shouldFit) {
  auditBulkLayer.clearLayers();
  if (!_auditMode) {
    if (_lastLegend) legend(_lastLegend.mode, _lastLegend.max);
    return;
  }
  var pts = [];
  _verifyFiltered.forEach(function(s) {
    if (typeof s.lat !== "number" || typeof s.lon !== "number") return;
    var col = verifyStatusColor(s.status);
    var m = L.circleMarker([s.lat, s.lon], {
      radius: 6,
      color: "#1d2a1d",
      weight: 1,
      fillColor: col,
      fillOpacity: 0.85
    });
    var tip = "#" + s.id + " " + (s.name || "Unnamed site") + " (" + (s.status || "Unknown") + ")" + (s.dup > 1 ? " · ×" + s.dup : "");
    m.bindTooltip(tip);
    m.on("click", function(ev) {
      L.DomEvent.stopPropagation(ev);
      if (measuring) { addMeasurePt(m.getLatLng()); return; }
      selectVerifySite(s.id, true);
    });
    m.addTo(auditBulkLayer);
    pts.push([s.lat, s.lon]);
  });
  if (shouldFit && pts.length) {
    map.fitBounds(L.latLngBounds(pts).pad(0.12), { maxZoom: 14 });
  }
  if (_lastLegend) legend(_lastLegend.mode, _lastLegend.max);
}

function setAuditMode(on) {
  _auditMode = !!on;
  var btn = $("auditModeBtn");
  if (btn) {
    btn.classList.toggle("active", _auditMode);
    btn.setAttribute("aria-pressed", _auditMode ? "true" : "false");
    btn.textContent = _auditMode ? "Exit Audit Mode" : "Enter Audit Mode";
  }
  var hideChk = $("verifyHideOther");
  if (_auditMode) {
    _prevHideOther = hideChk ? hideChk.checked : false;
    if (hideChk) hideChk.checked = true;
    update();
    updateFBA();
    renderAuditBulkLayer(true);
  } else {
    auditBulkLayer.clearLayers();
    if (hideChk) hideChk.checked = _prevHideOther;
    update();
    updateFBA();
    if (_lastLegend) legend(_lastLegend.mode, _lastLegend.max);
  }
}

function otherLayersHidden() {
  return !!($("verifyHideOther") && $("verifyHideOther").checked);
}

function verifyStatusColor(status) {
  if (!status) return "#546e7a";
  if (status === "Good") return "#2e7d32";
  if (status.indexOf("Fair") === 0) return "#ef6c00";
  return "#c62828";
}

function fmtCoord(v) {
  return typeof v === "number" && !isNaN(v) ? v.toFixed(6) : "—";
}

function fmtMeters(m) {
  if (typeof m !== "number" || isNaN(m)) return "—";
  return m >= 1000 ? (m / 1000).toFixed(2) + " km (" + Math.round(m).toLocaleString() + " m)" : Math.round(m).toLocaleString() + " m";
}

function hasNearestShore(s) {
  return typeof s.nearLat === "number" && typeof s.nearLon === "number" &&
    !isNaN(s.nearLat) && !isNaN(s.nearLon);
}

function hasDistinctNearest(s) {
  return hasNearestShore(s) &&
    (Math.abs(s.nearLat - s.lat) > 1e-6 || Math.abs(s.nearLon - s.lon) > 1e-6);
}

function makeVerifyIcon(color, isNearest) {
  if (isNearest) {
    return L.divIcon({
      className: "verify-pin-near",
      iconSize: [22, 22],
      iconAnchor: [11, 11],
      popupAnchor: [0, -11],
      html: '<svg width="22" height="22" viewBox="0 0 22 22"><polygon points="11,2 20,11 11,20 2,11" fill="#1565C0" stroke="#ffffff" stroke-width="2.5"/><circle cx="11" cy="11" r="2.5" fill="#ffffff"/></svg>'
    });
  }
  return L.divIcon({
    className: "verify-pin-source",
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -13],
    html: '<svg width="26" height="26" viewBox="0 0 26 26"><circle cx="13" cy="13" r="10" fill="' + color + '" stroke="#ffffff" stroke-width="3"/><circle cx="13" cy="13" r="11.5" fill="none" stroke="#1d2a1d" stroke-width="1"/><circle cx="13" cy="13" r="3" fill="#ffffff"/></svg>'
  });
}

function verifyPopupHtml(s) {
  var col = verifyStatusColor(s.status);
  var loc = [s.village, s.admin2, s.admin1, s.country].filter(Boolean).join(", ");
  var dupText = s.dup > 1
    ? '<b style="color:#b25000">Yes</b> (shared by ' + s.dup + ' sites)'
    : '<b style="color:#2e7d32">No</b> (unique, 1 site)';
  var w500Text = s.w500 === "Yes"
    ? '<b style="color:#2e7d32">Yes</b> (' + fmtMeters(s.dist) + ')'
    : '<b style="color:#c62828">No</b> (' + fmtMeters(s.dist) + ')';
  var nearText = hasNearestShore(s)
    ? '<code>' + fmtCoord(s.nearLat) + ', ' + fmtCoord(s.nearLon) + '</code>'
    : '<span style="color:#5a6b57">—</span>';

  return '<div class="vpop">' +
    '<h3>#' + s.id + ' &mdash; ' + escHtml(s.name || "Unnamed site") + '</h3>' +
    '<div class="vsub">' + escHtml(loc) + ((s.island && s.island.indexOf("Yes") === 0) ? ' &middot; <b>Island site</b>' : '') + '</div>' +
    '<span class="vstatus-pill" style="background:' + col + '">' + escHtml(s.status || "Unknown") + '</span>' +
    '<table>' +
      '<tr><td>Source (K, L)</td><td><code>' + fmtCoord(s.lat) + ', ' + fmtCoord(s.lon) + '</code></td></tr>' +
      '<tr><td>Within 500m?</td><td>' + w500Text + '</td></tr>' +
      '<tr><td>Duplicates (T)</td><td>' + dupText + '</td></tr>' +
      '<tr><td>Nearest Shore (X, Y)</td><td>' + nearText + '</td></tr>' +
    '</table>' +
    '<div class="vnotes"><b>Quality assessment &amp; notes:</b><br>' + escHtml(s.notes || "—") + '</div>' +
  '</div>';
}

function renderVerifyDetail(s) {
  var box = $("verifyDetail");
  if (!box) return;
  if (!s) {
    box.innerHTML = '<p class="note" style="margin:0">Select a site from the list above (ordered by Column A / Survey Row ID) to inspect its source coordinates (Cols K &amp; L) and audit details on the map.</p>';
    return;
  }
  var col = verifyStatusColor(s.status);
  var loc = [s.village, s.admin2, s.admin1, s.country].filter(Boolean).join(", ");
  var dupHtml = s.dup > 1
    ? '<b style="color:#b25000">Yes &mdash; shared by ' + s.dup + ' sites</b>'
    : '<b style="color:#2e7d32">No</b> (unique)';
  var w500Html = s.w500 === "Yes"
    ? '<b style="color:#2e7d32">Yes</b> (' + fmtMeters(s.dist) + ')'
    : '<b style="color:#c62828">No</b> (' + fmtMeters(s.dist) + ')';
  var hasNear = hasNearestShore(s);
  var nearHtml = hasNear
    ? '<code>' + fmtCoord(s.nearLat) + ', ' + fmtCoord(s.nearLon) + '</code>'
    : '<span style="color:#5a6b57">—</span>';

  var actions = '<div class="vactions">' +
    '<button type="button" id="vZoomSrc" class="btn small">Zoom to source</button>';
  if (hasNear && hasDistinctNearest(s)) {
    actions += '<button type="button" id="vZoomNear" class="btn small secondary">Zoom to nearest shore</button>' +
      '<button type="button" id="vFitBoth" class="btn small secondary">Fit both</button>';
  }
  actions += '</div>';

  box.innerHTML =
    '<h3>#' + s.id + ' &mdash; ' + escHtml(s.name || "Unnamed site") + '</h3>' +
    '<div class="vsub">' + escHtml(loc) + (s.lvfo ? ' &middot; LVFO #' + s.lvfo : '') + ((s.island && s.island.indexOf("Yes") === 0) ? ' &middot; <b>Island</b>' : '') + '</div>' +
    '<span class="vstatus-pill" style="background:' + col + '">' + escHtml(s.status || "Unknown") + '</span>' +
    '<table class="vgrid">' +
      '<tr><td>Source Lat, Lon (K, L)</td><td><code>' + fmtCoord(s.lat) + ', ' + fmtCoord(s.lon) + '</code></td></tr>' +
      '<tr><td>Within 500m of shore</td><td>' + w500Html + '</td></tr>' +
      '<tr><td>Duplicate coords (T)</td><td>' + dupHtml + '</td></tr>' +
      '<tr><td>Nearest Shore (X, Y)</td><td>' + nearHtml + '</td></tr>' +
    '</table>' +
    '<div class="vnotes"><b>Quality assessment &amp; notes:</b><br>' + escHtml(s.notes || "—") + '</div>' +
    actions;

  var zSrc = $("vZoomSrc");
  if (zSrc) zSrc.onclick = function() { map.setView([s.lat, s.lon], 15); };
  var zNear = $("vZoomNear");
  if (zNear) zNear.onclick = function() { map.setView([s.nearLat, s.nearLon], 15); };
  var zBoth = $("vFitBoth");
  if (zBoth) zBoth.onclick = function() {
    map.fitBounds(L.latLngBounds([[s.lat, s.lon], [s.nearLat, s.nearLon]]).pad(0.25), { maxZoom: 15 });
  };
}

function plotVerifySite(s, shouldZoom) {
  verifyLayer.clearLayers();
  _verifyHasNearestShown = false;
  if (!s || typeof s.lat !== "number" || typeof s.lon !== "number") {
    if (_lastLegend) legend(_lastLegend.mode, _lastLegend.max);
    return;
  }
  var col = verifyStatusColor(s.status);
  var showNear = !$("verifyShowNearest") || $("verifyShowNearest").checked;
  var distinctNear = showNear && hasDistinctNearest(s);

  if (distinctNear) {
    _verifyHasNearestShown = true;
    var p1 = L.latLng(s.lat, s.lon);
    var p2 = L.latLng(s.nearLat, s.nearLon);
    var shiftM = p1.distanceTo(p2);
    L.polyline([p1, p2], {
      color: "#1565C0",
      weight: 2.5,
      dashArray: "6,6",
      opacity: 0.9
    }).bindTooltip("Distance to nearest shoreline: " + fmtDist(shiftM)).addTo(verifyLayer);

    var nearMarker = L.marker([s.nearLat, s.nearLon], { icon: makeVerifyIcon("#1565C0", true), zIndexOffset: 900 });
    nearMarker.bindTooltip("Nearest shoreline for #" + s.id + " " + (s.name || ""));
    nearMarker.on("click", function(ev) {
      L.DomEvent.stopPropagation(ev);
      if (measuring) { addMeasurePt(nearMarker.getLatLng()); return; }
      nearMarker.bindPopup(
        '<div class="vpop">' +
          '<span class="vstatus-pill" style="background:#1565C0">Nearest Shoreline</span>' +
          '<h3>#' + s.id + ' &mdash; ' + escHtml(s.name || "Unnamed site") + '</h3>' +
          '<table>' +
            '<tr><td>Nearest Shore (X, Y)</td><td><code>' + fmtCoord(s.nearLat) + ', ' + fmtCoord(s.nearLon) + '</code></td></tr>' +
            '<tr><td>Distance from source</td><td>' + fmtDist(shiftM) + '</td></tr>' +
            (s.distSrc ? '<tr><td>Shoreline source</td><td>' + escHtml(s.distSrc) + '</td></tr>' : '') +
          '</table>' +
        '</div>',
        { maxWidth: 320 }
      ).openPopup();
    });
    nearMarker.addTo(verifyLayer);
  }

  var srcMarker = L.marker([s.lat, s.lon], { icon: makeVerifyIcon(col, false), zIndexOffset: 1000 });
  srcMarker.bindTooltip("#" + s.id + " " + (s.name || "Site") + " (" + (s.status || "") + ")");
  srcMarker.on("click", function(ev) {
    L.DomEvent.stopPropagation(ev);
    if (measuring) { addMeasurePt(srcMarker.getLatLng()); return; }
    srcMarker.bindPopup(verifyPopupHtml(s), { maxWidth: 340 }).openPopup();
  });
  srcMarker.addTo(verifyLayer);

  if (shouldZoom !== false) {
    if (distinctNear) {
      map.fitBounds(L.latLngBounds([[s.lat, s.lon], [s.nearLat, s.nearLon]]).pad(0.28), { maxZoom: 15 });
    } else {
      map.setView([s.lat, s.lon], 15);
    }
  }
  srcMarker.bindPopup(verifyPopupHtml(s), { maxWidth: 340 }).openPopup();
  if (_lastLegend) legend(_lastLegend.mode, _lastLegend.max);
}

function selectVerifySite(siteId, scrollIntoView) {
  var s = AUDIT.filter(function(x) { return x.id === siteId; })[0] || null;
  _verifySelected = s;
  var listEl = $("verifyList");
  if (listEl) {
    listEl.querySelectorAll(".verify-item.active").forEach(function(el) { el.classList.remove("active"); });
    if (s) {
      var activeEl = listEl.querySelector('.verify-item[data-id="' + s.id + '"]');
      if (activeEl) {
        activeEl.classList.add("active");
        if (scrollIntoView) activeEl.scrollIntoView({ block: "nearest" });
      }
    }
  }
  renderVerifyDetail(s);
  plotVerifySite(s, true);
}

function renderVerifyList() {
  var listEl = $("verifyList");
  if (!listEl) return;
  var q = ($("verifySearch") ? $("verifySearch").value : "").trim().toLowerCase();
  var sf = $("verifyStatusFilter") ? $("verifyStatusFilter").value : "all";

  _verifyFiltered = AUDIT.filter(function(s) {
    if (sf === "dup" && !(s.dup > 1)) return false;
    else if (sf === "gt500" && s.w500 !== "No") return false;
    else if (sf !== "all" && sf !== "dup" && sf !== "gt500" && s.status !== sf) return false;
    if (q) {
      var hay = (s.id + " " + s.name + " " + s.village + " " + s.admin2 + " " + s.admin1 + " " + s.country).toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  });

  if ($("verifyCount")) {
    $("verifyCount").textContent = _verifyFiltered.length.toLocaleString() + " of " + AUDIT.length.toLocaleString() + " sites";
  }
  if ($("auditCsvBtn")) {
    $("auditCsvBtn").disabled = !_verifyFiltered.length;
    $("auditCsvBtn").title = _verifyFiltered.length
      ? "Export " + _verifyFiltered.length.toLocaleString() + " currently filtered audit sites as CSV"
      : "No filtered sites to export";
  }

  if (!_verifyFiltered.length) {
    listEl.innerHTML = '<div class="note" style="padding:10px">No audit sites match the current search/filter.</div>';
    if (_auditMode) renderAuditBulkLayer(false);
    return;
  }

  var selId = _verifySelected ? _verifySelected.id : null;
  listEl.innerHTML = _verifyFiltered.map(function(s) {
    var col = verifyStatusColor(s.status);
    var sub = [s.country, s.admin2, s.village].filter(Boolean).join(" · ");
    var tags = "";
    if (s.dup > 1) tags += '<span class="vtag vtag-dup" title="Shared by ' + s.dup + ' sites">×' + s.dup + '</span>';
    if (s.w500 === "No") tags += '<span class="vtag vtag-out" title="Outside 500m of shore">&gt;500m</span>';
    return '<div class="verify-item' + (s.id === selId ? ' active' : '') + '" data-id="' + s.id + '" role="option">' +
      '<span class="vdot" style="background:' + col + '" title="' + escHtml(s.status) + '"></span>' +
      '<div class="vitem-main">' +
        '<div class="vitem-top"><span class="vitem-id">#' + s.id + '</span><span class="vitem-name">' + escHtml(s.name || "Unnamed") + '</span></div>' +
        '<div class="vitem-sub">' + escHtml(sub) + '</div>' +
      '</div>' +
      (tags ? '<div class="vitem-tags">' + tags + '</div>' : '') +
    '</div>';
  }).join("");
  if (_auditMode) renderAuditBulkLayer(false);
}

function stepVerify(delta) {
  if (!_verifyFiltered.length) return;
  var idx = -1;
  if (_verifySelected) {
    for (var i = 0; i < _verifyFiltered.length; i++) {
      if (_verifyFiltered[i].id === _verifySelected.id) { idx = i; break; }
    }
  }
  var nextIdx = idx < 0 ? (delta > 0 ? 0 : _verifyFiltered.length - 1) : (idx + delta + _verifyFiltered.length) % _verifyFiltered.length;
  selectVerifySite(_verifyFiltered[nextIdx].id, true);
}

function exportAuditCsv() {
  if (!_verifyFiltered.length) return;
  var head = [
    "Survey Row ID (#1)",
    "LVFO Site ID (#81)",
    "Country",
    "Admin 1",
    "Admin 2",
    "Village / Sublocation",
    "Landing Site Name",
    "Island Site? (#21)",
    "Source Latitude (Col K)",
    "Source Longitude (Col L)",
    "Best Verified Shore Distance (m)",
    "Shore Distance Source",
    "Within 500m of Shore?",
    "Coord Share Count (Col T)",
    "Point Quality Status",
    "Nearest Shoreline Latitude (Col X)",
    "Nearest Shoreline Longitude (Col Y)",
    "Quality Assessment & Spatial Notes"
  ];
  var lines = [head].concat(_verifyFiltered.map(function(s) {
    return [
      s.id,
      s.lvfo,
      s.country,
      s.admin1,
      s.admin2,
      s.village,
      s.name,
      s.island,
      s.lat,
      s.lon,
      s.dist,
      s.distSrc,
      s.w500,
      s.dup,
      s.status,
      s.nearLat,
      s.nearLon,
      s.notes
    ];
  }));
  var csv = "\uFEFF" + lines.map(function(r) {
    return r.map(function(v) {
      v = (v == null ? "" : String(v));
      return /["\n,]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }).join(",");
  }).join("\n");
  var sf = $("verifyStatusFilter") ? $("verifyStatusFilter").value : "all";
  var slug = String(sf).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "filtered";
  var a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  a.download = "site_audit_" + slug + ".csv";
  a.click();
}

function initSiteAudit() {
  var listEl = $("verifyList");
  if (!listEl) return;

  listEl.onclick = function(e) {
    var item = e.target.closest(".verify-item");
    if (!item) return;
    selectVerifySite(+item.dataset.id, false);
  };

  if ($("auditModeBtn")) {
    $("auditModeBtn").onclick = function() {
      setAuditMode(!_auditMode);
    };
  }
  if ($("auditCsvBtn")) {
    $("auditCsvBtn").onclick = exportAuditCsv;
  }
  if ($("verifySearch")) $("verifySearch").oninput = renderVerifyList;
  if ($("verifyStatusFilter")) {
    $("verifyStatusFilter").onchange = function() {
      renderVerifyList();
      if (_auditMode) renderAuditBulkLayer(true);
    };
  }
  if ($("verifyHideOther")) {
    $("verifyHideOther").onchange = function() {
      update();
      updateFBA();
    };
  }
  if ($("verifyShowNearest")) {
    $("verifyShowNearest").onchange = function() {
      if (_verifySelected) plotVerifySite(_verifySelected, false);
    };
  }
  if ($("verifyPrev")) $("verifyPrev").onclick = function() { stepVerify(-1); };
  if ($("verifyNext")) $("verifyNext").onclick = function() { stepVerify(1); };
  if ($("verifyClearBtn")) {
    $("verifyClearBtn").onclick = function() {
      _verifySelected = null;
      _verifyHasNearestShown = false;
      verifyLayer.clearLayers();
      listEl.querySelectorAll(".verify-item.active").forEach(function(el) { el.classList.remove("active"); });
      renderVerifyDetail(null);
      if (_lastLegend) legend(_lastLegend.mode, _lastLegend.max);
    };
  }

  renderVerifyList();
}

buildWeights(); buildVars(); initFBAControls(); initSiteAudit(); window._fit=true; update();
})();
