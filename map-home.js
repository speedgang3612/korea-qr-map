const guideHome = (() => {
  const el = id => document.getElementById(id);
  const words = {
    EN: { query: 'Where to?', menu: 'Explore Korea', chips: ['Food','Cafe','Transit','Sights'], live:'Seoul Live', weather:'Weather', help:'Emergency', go:'Directions', view:'Show on map', near:'Near map center', gps:'Near your location', unavailable:'Map unavailable. Reload to try again.', close:'Close', place:'Place', sights:'Seoul sights', zoom:['Zoom in','Zoom out'] },
    JA: { query: 'どこに行きますか？', menu: '韓国を探索', chips: ['グルメ','カフェ','交通','観光'], live:'ソウル・ライブ', weather:'天気', help:'緊急連絡先', go:'経路案内', view:'地図で表示', near:'地図の中心付近', gps:'現在地付近', unavailable:'地図を読み込めません。再読み込みしてください。', close:'閉じる', place:'場所', sights:'ソウルの観光地', zoom:['拡大','縮小'] },
    'ZH-HANS': { query:'想去哪里？', menu:'探索韩国', chips:['美食','咖啡','交通','景点'], live:'首尔实时', weather:'天气', help:'紧急电话', go:'路线', view:'在地图上显示', near:'地图中心附近', gps:'当前位置附近', unavailable:'地图加载失败，请刷新重试。', close:'关闭', place:'地点', sights:'首尔景点', zoom:['放大','缩小'] },
    'ZH-HANT': { query:'想去哪裡？', menu:'探索韓國', chips:['美食','咖啡','交通','景點'], live:'首爾即時人潮', weather:'天氣', help:'緊急聯絡', go:'路線', view:'在地圖上顯示', near:'地圖中心附近', gps:'目前位置附近', unavailable:'無法載入地圖，請重新整理。', close:'關閉', place:'地點', sights:'觀光景點', zoom:['放大','縮小'] }
  };
  const paths = {
    search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    locate:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
    menu:'<path d="M3 6h18M3 12h18M3 18h18"/>', close:'<path d="m6 6 12 12M18 6 6 18"/>',
    food:'<path d="M5 3v6a3 3 0 0 0 6 0V3M8 3v18m10 0V3c-3 1-4 8-3 10h3"/>',
    cafe:'<path d="M3 7h13v6a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5Zm13 1h2a3 3 0 0 1 0 6h-2M3 21h16"/>',
    transit:'<rect x="5" y="3" width="14" height="15" rx="4"/><path d="M5 10h14M8 21l2-3m6 3-2-3m-6-4h1m6 0h1"/>',
    sights:'<path d="M3 8h4l2-3h6l2 3h4v12H3Z"/><circle cx="12" cy="13" r="3"/>',
    live:'<path d="M2 20h20M4 20v-5h4v5m3 0V9h3v11m-4-11h5l-2.5-6Zm8 11v-8h3v8"/>',
    weather:'<circle cx="15" cy="8" r="4"/><path d="M15 1v1m7 6h-1m-1-5-1 1M5 19a4 4 0 1 1 .5-8 5 5 0 0 1 9 2 3 3 0 1 1 1 6Z"/>',
    phone:'<path d="m5 3 4 4-2 3c2 3 4 5 7 6l3-2 4 4-2 3C10 21 3 13 2 6Z"/>',
    arrow:'<path d="m3 10 18-7-7 18-3-8Z"/>'
  };
  const svg = key => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+paths[key]+'</svg>';
  const home = {lat:35.85,lng:127.8};
  let exploring = false;
  let map, markers = [], me, selected, lang = 'EN', wx = null, mapFailed = false, drawerTrigger, tileTimer;
  let places = [];
  const copy = () => words[lang];
  const point = item => new naver.maps.LatLng(item.mapy / 1e7, item.mapx / 1e7);
  let pinLabel;
  function showPinLabel(name, lng, lat, routeEnd = false) {
    pinLabel?.setMap(null);
    pinLabel = null;
    if (!map || lang !== 'ZH-HANT' || !name) return;
    const label = document.createElement('span');
    label.className = 'map-pin-name';
    label.lang = 'zh-Hant';
    label.textContent = name;
    pinLabel = new naver.maps.Marker({
      map, position:new naver.maps.LatLng(lat,lng), zIndex:215, clickable:false,
      icon:{content:label.outerHTML, anchor:new naver.maps.Point(-18,routeEnd ? 12 : 35)}
    });
  }
  function mapPoint() {
    const p = map?.getCenter();
    return p ? {lat:p.lat(),lng:p.lng()} : null;
  }
  function explore() {
    exploring = true;
    el('searchArea').hidden = false;
    syncShortcut();
  }
  function syncShortcut() {
    const nearby = exploring || !el('regionalSpots').hidden;
    el('seoulShortcutText').hidden = nearby;
    el('regionalShortcutText').hidden = !nearby;
    el('regionalShortcutText').textContent = regionalCopy[currentLang].title;
  }
  function center(lat,lng,zoom = 16) {
    if (!map) return;
    if (map.getZoom() !== zoom) map.setZoom(zoom);
    map.setCenter(new naver.maps.LatLng(lat,lng));
  }
  function useLocation() {
    exploring = false;
    el('searchArea').hidden = true;
    syncShortcut();
    center(userLat,userLng);
  }
  function searchOrigin() {
    if (exploring && map && map.getZoom() >= 10) return mapPoint();
    return exploring ? null : nationwide.gps();
  }
  function pickSightOrigin(active, origin) {
    el('sightPicker').hidden = el('sightCrosshair').hidden = !active;
    el('explorer').classList.toggle('picking-sight', active);
    showMarkers(!active && !walkGuide.active());
    if (active) {
      if (origin) center(origin.lat,origin.lng);
      else if (map.getZoom() < 10 && nationwide.gps()) center(userLat,userLng);
      el('sightPickConfirm').focus({preventScroll:true});
    }
  }
  function clearLocation() {
    me?.setMap(null);
    me = null;
  }
  function position(lat,lng,recenter) {
    if (!map) return;
    const at = new naver.maps.LatLng(lat,lng);
    if (!me) me = new naver.maps.Marker({
      map, position:at, zIndex:220, clickable:false,
      icon:{
        content:`<svg class="position-person" viewBox="0 0 32 40" width="32" height="40" aria-hidden="true">
          <g fill="#1465bf" stroke="white" stroke-width="3" paint-order="stroke" stroke-linejoin="round">
            <circle cx="19" cy="6" r="4"/>
            <path d="M17 11c2-1 4 0 5 2l2 5 5 3-2 3-7-4-2-3-2 7 5 5 3 8-4 1-4-8-5-4-2 6-5 6-3-3 5-6 3-11-3 2-2 5-4-1 3-8 8-5z"/>
          </g>
        </svg>`,
        anchor:new naver.maps.Point(15,38)
      }
    });
    else me.setPosition(at);
    if (recenter && !walkGuide.active() && !exploring && !selected && el('sightPicker').hidden) center(lat,lng);
  }
  function weather(temp,emoji) {
    wx = temp == null ? null : {temp,emoji};
    el('weatherShortcut').querySelector('span').textContent = wx ? wx.emoji+' '+wx.temp+'°C' : copy().weather;
  }
  function language(next) {
    lang = next;
    const t = copy();
    el('placeQuery').placeholder = t.query;
    el('placeQuery').setAttribute('aria-label',t.query);
    el('placeSearch').querySelector('[type=submit]').setAttribute('aria-label',t.query);
    el('locate').setAttribute('aria-label',i18n[next].locationCta);
    el('menuToggle').setAttribute('aria-label',t.menu);
    el('drawerTitle').textContent = t.menu;
    document.querySelectorAll('.map-chips span').forEach((node,i) => node.textContent = t.chips[i]);
    el('liveShortcut').querySelector('small').textContent = t.live;
    syncShortcut();
    el('emergencyShortcut').querySelector('span').textContent = t.help;
    document.querySelectorAll('[data-mode-label]').forEach(button => {
      button.textContent = button.dataset.modeLabel === 'walk' ? i18n[next].walkRouteTitle : i18n[next].transitRouteTitle;
    });
    ['dismissPlace','closeDrawer'].forEach(id => el(id).setAttribute('aria-label',t.close));
    ['zoomIn','zoomOut'].forEach((id,i) => el(id).setAttribute('aria-label',t.zoom[i]));
    weather(wx?.temp,wx?.emoji);
    if (walkGuide.active()) walkGuide.language();
    else if (selected) showCard(selected);
    if (mapFailed) el('mapMessage').textContent = t.unavailable;
  }
  function closeDrawer() {
    if (el('guideDrawer').hidden) return;
    el('guideDrawer').hidden = el('drawerShade').hidden = true;
    el('explorer').inert = false;
    el('menuToggle').setAttribute('aria-expanded','false');
    drawerTrigger?.focus();
  }
  function openDrawer(id) {
    drawerTrigger = document.activeElement;
    el('guideDrawer').hidden = el('drawerShade').hidden = false;
    el('explorer').inert = true;
    el('menuToggle').setAttribute('aria-expanded','true');
    el('closeDrawer').focus();
    const target = id && el(id);
    if (target) target.scrollIntoView({block:'start'});
    else el('guideDrawer').scrollTop = 0;
  }
  function dismiss() {
    walkGuide.close(false);
    selected = null;
    showPinLabel();
    el('placeCard').hidden = true;
    el('guideUtilities').hidden = false;
  }
  function showCard(item) {
    walkGuide.close(false);
    selected = item;
    showPinLabel(item.hantName,item.mapx/1e7,item.mapy/1e7);
    el('placeKind').textContent = item.icon === 'sights' ? copy().chips[3] : item.icon === 'transit' ? copy().chips[2] : copy().place;
    el('placeName').textContent = item.nameEn || item.nameKo;
    el('placeAddress').textContent = [item.nameKo !== item.nameEn && item.nameEn ? item.nameKo : '', item.addrEn || item.addrKo].filter(Boolean).join(' · ');
    el('placeCard').hidden = false;
    el('guideUtilities').hidden = true;
  }
  function showMarkers(visible) {
    markers.forEach(marker => marker.setMap(visible ? map : null));
  }
  function draw() {
    if (!map) return;
    showMarkers(false);
    markers = places.filter(p => Number(p.mapx) && Number(p.mapy)).map(item => {
      const icon = item.icon || 'locate';
      const marker = new naver.maps.Marker({map,position:point(item),title:item.nameEn || item.nameKo,icon:{
        content:'<div class="guide-pin pin-'+icon+'">'+svg(icon)+'</div>',anchor:new naver.maps.Point(16,39)
      }});
      naver.maps.Event.addListener(marker,'click',() => {
        if (el('sightPicker').hidden) showCard(item);
        else center(item.mapy/1e7,item.mapx/1e7);
      });
      return marker;
    });
  }
  function selectResult(item) {
    closeResults();
    if (!places.includes(item)) { places = [item]; draw(); }
    explore();
    center(item.mapy/1e7,item.mapx/1e7);
    showCard(item);
    el('placeDirections').focus({preventScroll:true});
  }
  function failed() {
    mapFailed = true;
    el('mapMessage').textContent = copy().unavailable;
    el('mapMessage').hidden = false;
  }
  function initialize() {
    if (mapFailed) return;
    try {
      const maps = naver.maps;
      map = new maps.Map('exploreMap',{center:new maps.LatLng(home.lat,home.lng),zoom:6,zoomControl:false});
      map.fitBounds(new maps.LatLngBounds(
        new maps.LatLng(33.05,125.0), new maps.LatLng(38.7,130.9)
      ), {top:18,right:8,bottom:22,left:8});
      maps.Event.addListener(map,'zoom_changed',() => {
        if (!locationReady && map.getZoom() >= 10 && el('sightPicker').hidden && !walkGuide.active()) explore();
      });
      maps.Event.addListener(map,'center_changed',nationwide.updatePicker);
      maps.Event.addListener(map,'dragstart',nationwide.moved);
      maps.Event.addListener(map,'dragend',() => {
        if (el('sightPicker').hidden && !walkGuide.active()) explore();
      });
      maps.Event.addListener(map,'click',event => {
        if (!el('sightPicker').hidden && event.coord) {
          if (map.getZoom() < 10) map.setZoom(13);
          map.setCenter(event.coord);
          nationwide.moved();
        }
      });
      new ResizeObserver(([entry]) => {
        const {width,height} = entry.contentRect;
        if (width && height) map.setSize(new maps.Size(Math.round(width),Math.round(height)));
      }).observe(el('exploreMap').parentElement);
      maps.Event.addListener(map,'tilesloaded',() => {
        const visibleTiles = [...el('exploreMap').querySelectorAll('img')].some(img => img.complete && img.naturalWidth >= 256);
        if (!mapFailed && visibleTiles) {
          clearTimeout(tileTimer);
          el('mapMessage').hidden = true;
        }
      });
      tileTimer = setTimeout(() => { el('mapMessage').textContent = copy().unavailable; el('mapMessage').hidden = false; },20000);
      draw();
      if (nationwide.gps()) position(userLat,userLng,!selected && !walkGuide.active());
      if (selected) {
        center(selected.mapy/1e7,selected.mapx/1e7);
        showPinLabel(selected.hantName,selected.mapx/1e7,selected.mapy/1e7);
      }
    } catch { failed(); }
  }
  function start() {
    document.querySelectorAll('[data-icon]').forEach(node => node.insertAdjacentHTML('afterbegin',svg(node.dataset.icon)));
    el('menuToggle').onclick = () => openDrawer();
    el('closeDrawer').onclick = el('drawerShade').onclick = closeDrawer;
    el('guideDrawer').addEventListener('keydown',event => {
      if (event.key === 'Escape') { event.stopPropagation(); closeDrawer(); }
      if (event.key !== 'Tab') return;
      const focusable = [...el('guideDrawer').querySelectorAll('button,a[href],[tabindex="0"]')].filter(node => node.getClientRects().length);
      const first = focusable[0], last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) {event.preventDefault(); last.focus();}
      if (!event.shiftKey && document.activeElement === last) {event.preventDefault(); first.focus();}
    });
    el('liveShortcut').onclick = () => {
      if (exploring || !el('regionalSpots').hidden) searchNearby('sights');
      else openDrawer('liveSpotsScroll');
    };
    el('weatherShortcut').onclick = () => openDrawer(locationReady ? 'weatherBar' : 'locationBar');
    el('emergencyShortcut').onclick = () => openDrawer('emergencyContacts');
    el('locate').onclick = () => {
      dismiss();
      if (nationwide.gps()) useLocation();
      else {
        exploring = false;
        el('searchArea').hidden = true;
        syncShortcut();
        openDrawer('locationBar');
        initLocation();
      }
    };
    el('zoomIn').onclick = () => map?.setZoom(map.getZoom()+1);
    el('zoomOut').onclick = () => map?.setZoom(map.getZoom()-1);
    el('dismissPlace').onclick = dismiss;
    function routeToSelection(mode) {
      if (!selected) return;
      loadInternalRoute(mode,nationwide.routeGps(),{
        nameKo:selected.nameKo,displayName:selected.nameEn || selected.nameKo,
        lat:selected.mapy/1e7,lng:selected.mapx/1e7,kakaoId:selected.kakaoId,hantName:selected.hantName
      });
    }
    el('placeDirections').onclick = () => routeToSelection('walk');
    el('placeTransit').onclick = () => routeToSelection('traffic');
    document.querySelectorAll('[data-category]').forEach(button => button.onclick = () => {
      const type = button.dataset.category;
      searchNearby(type);
    });
    el('placeSearch').onsubmit = async event => {
      event.preventDefault();
      const q = el('placeQuery').value.trim();
      if (!q) return;
      el('placeQuery').blur();
      nationwide.search(q);
    };
    nationwide.setup();
    window.navermap_authFailure = failed;
    const sdk = document.createElement('script');
    sdk.src = 'https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=h6lriwqixr&language='+({EN:'en',JA:'ja','ZH-HANS':'zh','ZH-HANT':'zh'}[lang]);
    sdk.onload = initialize;
    sdk.onerror = failed;
    document.head.append(sdk);
  }
  function results(items) {
    places = items;
    dismiss();
    draw();
  }
  return {start,language,copy,weather,syncShortcut,showMarkers,clearLocation,openDrawer,closeDrawer,searchOrigin,position,center,mapPoint,explore,useLocation,selectResult,results,showPinLabel,pickSightOrigin,
    walkingMap:() => mapFailed ? null : map,
    restoreCard:() => selected ? showCard(selected) : dismiss()};
})();
