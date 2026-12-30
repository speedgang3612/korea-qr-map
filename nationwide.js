// Location-independent search, transit and shared point picker.
const nationwide = (() => {
  const el = id => document.getElementById(id);
  const labels = {
    EN:['Search this area','All Korea','Move the pin to the starting point.','Start here','Change start','From selected point','Zoom in or move the map to a place in Korea.','Search here','Choose a place in Korea or use your location.','Bus stop','In this area','Some transit data is unavailable.'],
    JA:['このエリアを検索','韓国全域','ピンを出発地点に合わせてください。','ここから出発','出発地を変更','選択地点から','韓国国内に地図を移動または拡大してください。','ここを検索','韓国国内の地点または現在地を選択してください。','バス停','このエリア','一部の交通情報を取得できません。'],
    'ZH-HANS':['搜索此区域','韩国全国','将标记移至出发点。','从这里出发','更改起点','从所选地点出发','请放大地图或移至韩国境内。','搜索这里','请选择韩国境内的地点或使用当前位置。','公交站','此区域内','部分交通信息暂时无法获取。'],
    'ZH-HANT':['搜尋此區域','韓國全境','將圖釘移至出發點。','從這裡出發','更改起點','從所選地點出發','請放大地圖或移至韓國境內。','搜尋這裡','請選擇韓國境內的地點或使用目前位置。','公車站','此區域內','部分交通資訊暫時無法取得。']
  };
  function copy() {
    const [area, country, startHint, start, change, fromPoint, zoom, here, choose, stop, inArea, partial] = labels[currentLang];
    return {area, country, startHint, start, change, fromPoint, zoom, here, choose, stop, inArea, partial};
  }
  const valid = p => p && p.lat >= 32 && p.lat <= 39.5 && p.lng >= 124 && p.lng <= 132;
  const gps = () => locationReady && valid({lat:userLat,lng:userLng}) ? {lat:userLat,lng:userLng,gps:true} : null;
  const routeText = {
    EN: {
      same:'The pin is at your destination. Use your location or move the pin to your start.',
      blocked:'Location access denied. Open korea-guide.kr in Chrome or Safari and allow location, or move the pin to your start.',
      manual:'Location unavailable. Tap the map or move the pin to choose your start.',
      coarse:'Location is approximate. Check the pin and adjust it before confirming.',
      noTransit:'No public transit route found', alternatives:'Try walking or choose a different starting point.'
    },
    JA: {
      same:'ピンが目的地にあります。現在地を使うか、出発地にピンを移動してください。',
      blocked:'位置情報が許可されていません。ChromeかSafariで korea-guide.kr を開いて許可するか、出発地にピンを移動してください。',
      manual:'位置情報を取得できません。地図をタップして出発地を選んでください。',
      coarse:'おおよその位置です。出発地のピンを確認して調整してください。',
      noTransit:'公共交通の経路が見つかりません', alternatives:'徒歩に切り替えるか、出発地を変更してください。'
    },
    'ZH-HANS': {
      same:'标记在目的地。请使用当前位置或将标记移至起点。',
      blocked:'定位权限被拒绝。请在 Chrome 或 Safari 中打开 korea-guide.kr 并允许定位，或移动标记选择起点。',
      manual:'无法定位。请点击地图或移动标记选择起点。',
      coarse:'位置为大致范围。请确认并调整起点标记。',
      noTransit:'未找到公共交通路线', alternatives:'请尝试步行或更改起点。'
    },
    'ZH-HANT': {
      same:'圖釘位於目的地。請使用目前位置或將圖釘移至起點。',
      blocked:'定位權限遭拒。請在 Chrome 或 Safari 中開啟 korea-guide.kr 並允許定位，或移動圖釘選擇起點。',
      manual:'無法定位。請點選地圖或移動圖釘選擇起點。',
      coarse:'位置為大致範圍。請確認並調整起點圖釘。',
      noTransit:'找不到大眾運輸路線', alternatives:'請嘗試步行或更改起點。'
    }
  };
  const routeCopy = () => routeText[currentLang];
  const samePoint = (a,b) => valid(a) && valid(b) && haversine(a.lat,a.lng,b.lat,b.lng) < 10;
  const routeGps = () => locationAccuracy > 150 || Date.now()-locationFixTime > 120000 ? null : gps();
  let picker = null, previous = {type:'sights'};
  function language() {
    const t = copy();
    el('searchArea').textContent = t.area;
    el('walkChange').textContent = t.change;
    updatePicker();
    el('sightPickConfirm').textContent = picker?.target ? t.start : t.here;
    el('sightPickCancel').textContent = sightPickCopy[currentLang].cancel;
    el('pickGps').textContent = el('sightUseGps').textContent = i18n[currentLang].locationCta;
    el('sightPickOpen').textContent = sightPickCopy[currentLang].choose;
    if (!regionalSearch) el('regionalShortcutText').textContent = regionalCopy[currentLang].title;
  }
  function updatePicker() {
    if (!picker) return;
    const atDestination = samePoint(guideHome.mapPoint(), picker.target);
    const route = routeCopy(), t = copy();
    const button = el('sightPickConfirm');
    button.disabled = Boolean(atDestination);
    el('pickGps').disabled = Boolean(picker.waiting);
    el('sightPicker').classList.toggle('prefer-gps', Boolean(atDestination));
    const hint = el('sightPickHint');
    if (picker.waiting) hint.textContent = i18n[currentLang].locationLoading;
    else if (picker.failure) {
      const errors = i18n[currentLang].locationErrors;
      hint.textContent = picker.target ? (picker.failure === 1 ? route.blocked : route.manual) :
        (errors[picker.failure] || errors.other)[0] + ' · ' + t.choose;
    } else if (atDestination) hint.textContent = route.same;
    else if (picker.coarse) hint.textContent = route.coarse;
    else hint.textContent = picker.target ? t.startHint : t.choose;
  }
  function moved() {
    if (!picker) return;
    picker.waiting = picker.failure = picker.coarse = false;
    updatePicker();
  }
  function pick(target, confirm, cancel, origin) {
    if (!guideHome.walkingMap()) {
      showToast(guideHome.copy().unavailable);
      cancel?.();
      return;
    }
    guideHome.closeDrawer();
    closeResults();
    picker = {target,confirm,cancel};
    guideHome.pickSightOrigin(true, origin);
    language();
    if (el('sightPickConfirm').disabled) el('pickGps').focus({preventScroll:true});
  }
  function finish(point) {
    const action = picker;
    if (!action) return;
    picker = null;
    guideHome.pickSightOrigin(false);
    if (point) action.confirm(point);
    else action.cancel?.();
  }
  function pickStart(target,confirm,cancel,origin) {
    const coarse = !origin && gps() && !routeGps() && locationAccuracy > 150;
    pick(target, confirm, cancel, origin || (coarse && gps()) || guideHome.searchOrigin() || target);
    if (!picker) return;
    picker.coarse = coarse;
    if (!origin && locationUiState === 'error') picker.failure = lastLocationErrorCode;
    if (!origin && locationUiState === 'loading' && !gps()) picker.waiting = true;
    updatePicker();
  }
  function locationChanged() {
    if (!picker?.waiting) return;
    if (gps() && locationUiState === 'success') {
      picker.waiting = false;
      picker.coarse = Boolean(picker.target && !routeGps());
      guideHome.useLocation();
      if (picker.coarse || samePoint(gps(),picker.target)) updatePicker();
      else finish(gps());
    } else if (locationUiState !== 'loading') {
      picker.waiting = false;
      picker.failure = lastLocationErrorCode || 'other';
      updatePicker();
    }
  }
  function setup() {
    el('sightPickCancel').onclick = () => finish();
    el('sightPickConfirm').onclick = () => {
      const point = guideHome.mapPoint();
      if (!valid(point) || guideHome.walkingMap().getZoom() < 10) {
        el('sightPickHint').textContent = copy().zoom;
        return;
      }
      if (samePoint(point,picker.target)) { updatePicker(); return; }
      if (!picker.target) guideHome.explore();
      finish(point);
    };
    el('pickGps').onclick = () => {
      if (!picker || picker.waiting) return;
      picker.waiting = true;
      picker.failure = false;
      updatePicker();
      if (!gps() || (picker.target && !routeGps())) initLocation();
      else locationChanged();
    };
    el('sightPickOpen').onclick = () => pick(false, point => run(previous,point));
    el('sightUseGps').onclick = () => {
      if (gps()) { guideHome.useLocation(); run(previous,gps()); }
      else {
        pick(false, point => run(previous,point));
        if (picker) el('pickGps').click();
      }
    };
    el('placeQuery').oninput = event => { event.target.dataset.changed = 'yes'; };
    el('searchArea').onclick = () => {
      const point = guideHome.mapPoint(), map = guideHome.walkingMap();
      if (!valid(point) || !map || map.getZoom() < 10) { showToast(copy().zoom); return; }
      const bounds = map.getBounds(), sw = bounds.getSW(), ne = bounds.getNE();
      const rect = [Math.max(124,sw.lng()),Math.max(32,sw.lat()),Math.min(132,ne.lng()),Math.min(39.5,ne.lat())];
      guideHome.explore();
      const input = el('placeQuery');
      const spec = input.dataset.changed && input.value.trim() ? parse(input.value.trim()) : previous;
      run(spec,{...point,rect});
    };
  }

  const busTiles = new Map();
  function tile(key) {
    if (!busTiles.has(key)) {
      if (busTiles.size >= 12) busTiles.delete(busTiles.keys().next().value);
      const request = fetch('data/bus/' + key + '.json').then(res => {
        if (!res.ok) throw Error('Bus data ' + res.status);
        return res.json();
      }).catch(err => {busTiles.delete(key); throw err;});
      busTiles.set(key, request);
    }
    return busTiles.get(key);
  }
  function inside({lat,lng}, rect) {
    return !rect || (lng >= rect[0] && lat >= rect[1] && lng <= rect[2] && lat <= rect[3]);
  }
  async function buses(origin) {
    const {lat,lng,rect} = origin;
    const keys = await tile('index');
    // Include adjacent tiles even when the pin is just across a tile boundary.
    const nearby = keys.filter(key => {
      const [y,x] = key.split('-').map(n => n / 4);
      return y <= lat+.046 && y+.25 >= lat-.046 && x <= lng+.06 && x+.25 >= lng-.06;
    });
    const groups = await Promise.all(nearby.map(tile));
    const found = [];
    for (const group of groups) for (const [y,x,nameKo,no] of group) {
      const p = {lat:y/1e5,lng:x/1e5};
      const dist = haversine(lat,lng,p.lat,p.lng);
      if (dist > 5000 || !inside(p,rect)) continue;
      found.push({dist, nameKo, addrKo:'버스정류장 ' + no, stopNo:no,
        mapx:x*100, mapy:y*100, icon:'transit'});
    }
    return found.sort((a,b)=>a.dist-b.dist).slice(0,12);
  }

  const generic = {
    restaurant:['food','restaurant','restaurants','음식점','맛집','グルメ','レストラン','餐厅','餐廳','美食'],
    cafe:['cafe','café','coffee','카페','カフェ','咖啡','咖啡厅','咖啡廳'],
    bus:['bus','bus stop','버스정류장','バス停','公交站','公車站'],
    subway:['subway','metro','지하철역','地下鉄駅','地铁站','捷運站','地鐵站'],
    sights:['sights','attractions','관광명소','観光地','景点','景點'],
    rail:['train station','railway station','기차역','鉄道駅','火车站','火車站'],
    terminal:['bus terminal','버스터미널','バスターミナル','客运站','客運站'],
    airport:['airport','공항','空港','机场','機場'],
    accommodation:['hotel','호텔','ホテル','酒店','飯店']
  };
  const transport = {rail:'기차역',terminal:'버스터미널',airport:'공항'};
  const names = {
    '태종대유원지':['taejongdae','taejongdae park','taejongdae resort park','taejongdae recreation area','太宗台','太宗臺','テジョンデ'],
    '해운대해수욕장':['haeundae beach','해운대 해수욕장','海雲台海水浴場','海云台海水浴场'],
    '해운대':['haeundae','海雲台','海云台','ヘウンデ'],
    '부산역':['busan station','釜山駅','釜山站'],
    '제주국제공항':['jeju airport','jeju international airport','済州空港','濟州機場','济州机场'],
    '인천국제공항':['incheon airport','incheon international airport','仁川空港','仁川机场','仁川機場'],
    '서울역':['seoul station','ソウル駅','首尔站','首爾站'],
    '명동대성당':['myeongdong cathedral','明洞聖堂','明洞圣堂'],
    '경복궁':['gyeongbokgung','gyeongbokgung palace','景福宮','景福宫'],
    '전주한옥마을':['jeonju hanok village','全州韓屋村','全州韩屋村'],
    '불국사':['bulguksa','bulguksa temple','仏国寺','佛國寺','佛国寺'],
    '강릉역':['gangneung station','江陵駅','江陵站']
  };
  const match = (table,q) => Object.keys(table).find(key => table[key].includes(q.toLowerCase()));
  async function places(query, code, origin, radius) {
    const params = new URLSearchParams(code ? {code} : {query});
    params.set('size','12');
    if (!origin) params.set('scope','national');
    else {
      params.set('x',origin.lng);
      params.set('y',origin.lat);
      if (origin.rect) {
        params.set('scope','area');
        params.set('rect',origin.rect.join(','));
      } else params.set('radius',radius);
    }
    const endpoint = code ? 'kakao-category' : 'kakao-keyword';
    const res = await fetch(WORKER_BASE + '/api/' + endpoint + '?' + params, {signal:requestTimeout(10000)});
    if (!res.ok) throw Error('Kakao ' + res.status);
    const data = await res.json();
    const from = origin || gps();
    return (data.documents || []).flatMap(d => {
      const p = {lat:Number(d.y), lng:Number(d.x)};
      if (!valid(p) || !inside(p,origin?.rect)) return [];
      return [{nameKo:d.place_name,addrKo:d.road_address_name || d.address_name || '',
        mapx:Math.round(p.lng*1e7),mapy:Math.round(p.lat*1e7),kakaoId:d.id,
        icon:({SW8:'transit',AT4:'sights',FD6:'food',CE7:'cafe'})[d.category_group_code || code] || 'locate',
        dist:from ? haversine(from.lat,from.lng,p.lat,p.lng) : null}];
    });
  }
  async function queryPlaces(spec, origin, token) {
    const {type,query} = spec;
    if (type === 'bus') return buses(origin);
    const name = query ? match(names,query) || query : CATS[type].query;
    const radii = !origin || origin.rect ? [null] : ['sights','subway'].includes(type) ? [5000,20000] : [1000,5000,20000];
    let items = [];
    for (const radius of radii) {
      if (token !== resultsVersion) break;
      if (type === 'hospital') {
        const both = await Promise.all(['HP8','PM9'].map(code=>places('',code,origin,radius)));
        items = both.flatMap(group=>group.slice(0,6)).sort((a,b)=>a.dist-b.dist);
      } else items = await places(name,CATS[type]?.code,origin,radius);
      if (items.length >= 3 || (items.length && type === 'subway')) break;
    }
    if (!items.length && query && !/[가-힣]/.test(name) && token === resultsVersion) {
      const [ko] = await deepLTranslate([name],requestTimeout(4000),'KO').catch(()=>[]);
      if (ko && ko !== name && ko.length <= 100 && token === resultsVersion)
        items = await places(ko,null,origin,radii.at(-1));
    }
    return items;
  }

  async function run(spec, origin) {
    previous = spec;
    delete el('placeQuery').dataset.changed;
    const {type,query} = spec;
    if ((type || spec.local) && !valid(origin)) {
      pick(false,point=>run(spec,point));
      return;
    }
    const title = spec.title || query || (type === 'transit' ? guideHome.copy().chips[2] :
      type === 'sights' ? regionalCopy[currentLang].title :
      el('card-label-' + type).innerHTML.replace(/<br\s*\/?>/gi,' '));
    openPanel({label:title, icon:query ? '⌕' : type === 'transit' ? '🚇' : CATS[type].icon});
    el('sightOriginTools').hidden = !origin;
    el('sightUseGps').hidden = Boolean(origin?.gps);
    showLoading();
    const token = resultsVersion;
    try {
      let items, partial = false;
      if (type === 'transit') {
        const groups = await Promise.allSettled([buses(origin),queryPlaces({type:'subway'},origin,token)]);
        if (groups.every(g=>g.status==='rejected')) throw groups[0].reason;
        partial = groups.some(g=>g.status==='rejected');
        items = groups.flatMap((g,i)=>g.value?.slice(0,i ? 4 : 8) || []).sort((a,b)=>a.dist-b.dist);
      } else items = await queryPlaces(spec,origin,token);
      if (token !== resultsVersion) return;
      if (!items.length) {
        if (partial) showError(copy().partial);
        else showEmpty();
        return;
      }
      lastItems = items.slice(0,12);
      const label = !origin ? copy().country : origin.rect ? copy().inArea : origin.gps ? guideHome.copy().gps : guideHome.copy().near;
      const display = translations => {
        if (token !== resultsVersion) return;
        renderResults(lastItems.map((item,i) => {
          const name = translations[i*2] || item.nameKo;
          return {...item, nameEn:name, addrEn:item.stopNo != null ? (copy().stop+' '+item.stopNo).trim() :
              translations[i*2+1] || item.addrKo, hantName:currentLang === 'ZH-HANT' ? name : undefined};
        }));
        el('rpCount').textContent = label + ' · ' + lastItems.length;
        if (partial && !translations.length) showToast(copy().partial);
      };
      display([]);
      try {
        const translated = await deepLTranslate(lastItems.flatMap(it=>[it.nameKo,it.addrKo]),requestTimeout(6000));
        if (translated.length) display(translated);
      } catch { /* Keep the Korean results available. */ }
    } catch (error) {
      if (token === resultsVersion) showError(error.message,spotNaverUrl(query || CATS[type]?.query || '대중교통',origin));
    }
  }

  function parse(query) {
    const type = match(generic,query);
    if (transport[type]) return {query:transport[type],local:true,title:query};
    return type ? {type} : {query};
  }
  function search(query) {
    const spec = parse(query);
    run(spec,spec.type || spec.local ? guideHome.searchOrigin() : null);
  }
  return {setup,language,copy,pickStart,samePoint,routeCopy,routeGps,moved,updatePicker,locationChanged,gps,valid,search,
    nearby:type=>run({type},guideHome.searchOrigin())};
})();
