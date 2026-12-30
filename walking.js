// All geometry uses the provider's WGS84 [longitude, latitude] order.
const walkGeometry = (() => {
  const metersY = 111195;
  function project(point, start, end) {
    const metersX = metersY * Math.cos(point[1] * Math.PI / 180);
    const x = (point[0]-start[0])*metersX, y = (point[1]-start[1])*metersY;
    const dx = (end[0]-start[0])*metersX, dy = (end[1]-start[1])*metersY;
    const length = Math.hypot(dx,dy);
    const fraction = length ? Math.min(1,Math.max(0,(x*dx+y*dy)/(length*length))) : 0;
    return {length,fraction,offset:Math.hypot(x-fraction*dx,y-fraction*dy)};
  }
  function prepare(data) {
    if (data.truncated || !Array.isArray(data.steps)) return null;
    let length = 0, previousEnd;
    const segments = [], ends = [];
    for (const [stepIndex,step] of data.steps.entries()) {
      const points = step.points || [];
      if (!Array.isArray(points) || points.some(p => !Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) return null;
      const before = length;
      if (points.length && previousEnd && project(previousEnd,points[0],points[0]).offset > 35) return null;
      for (let i=1; i<points.length; i++) {
        const start = points[i-1], end = points[i];
        const size = project(start,start,end).length;
        if (size < 0.05) continue;
        segments.push({start,end,size,at:length,stepIndex});
        length += size;
      }
      if (before === length && step.distance > 1) return null;
      if (points.length) previousEnd = points.at(-1);
      ends.push(length);
    }
    return segments.length ? {segments,ends,length} : null;
  }
  function match(shape, point, previous, maxAdvance) {
    let best;
    for (const segment of shape.segments) {
      if (segment.at+segment.size < previous-20 || segment.at > previous+maxAdvance) continue;
      const projected = project(point,segment.start,segment.end);
      const progress = segment.at + segment.size*projected.fraction;
      if (progress > previous+maxAdvance) continue;
      if (!best || projected.offset < best.offset-1 ||
          (Math.abs(projected.offset-best.offset)<=1 && Math.abs(progress-previous)<Math.abs(best.progress-previous))) {
        best = {progress,offset:projected.offset};
      }
    }
    return best;
  }
  return {prepare,match,distance:(a,b) => project(a,b,b).offset};
})();

const walkGuide = (() => {
  const $ = id => document.getElementById(id);
  const strings = {
    EN:{walk:'Walk',gps:'From your location',loading:'Finding a walking route…',start:'Start walking',stop:'End walk',options:'Other routes',waiting:'Waiting for your current location…',weak:'GPS is imprecise. Waiting for a better fix.',lost:'Location unavailable. Check location access and try again.',off:'You appear to be off the route.',reroute:'Recalculate from here',retry:'Try again',arrived:'You have arrived',done:'Done',next:'Next',left:'remaining',min:'min',error:'Walking route unavailable. Try again or choose another route.',missing:'Route geometry is unavailable for this trip.',map:'The map is unavailable. Reload to try again.',close:'Close walking directions',follow:'Follow the marked walking route.',sample:'Local preview',current:'Your location',route:'Walking route'},
    JA:{walk:'徒歩',gps:'現在地から',loading:'徒歩経路を検索中…',start:'徒歩案内を開始',stop:'案内を終了',options:'他の経路',waiting:'現在地を確認中…',weak:'位置精度が低いため更新を待っています。',lost:'位置情報を確認して再試行してください。',off:'経路から外れています。',reroute:'現在地から再検索',retry:'再試行',arrived:'目的地に到着しました',done:'完了',next:'次',left:'残り',min:'分',error:'徒歩経路を取得できません。',missing:'この経路の座標を取得できません。',map:'地図を読み込めません。',close:'経路を閉じる',follow:'地図の徒歩経路に沿って進んでください。',sample:'ローカルプレビュー',current:'現在地',route:'徒歩経路'},
    'ZH-HANS':{walk:'步行',gps:'从当前位置出发',loading:'正在查询步行路线…',start:'开始步行',stop:'结束导航',options:'其他路线',waiting:'正在获取当前位置…',weak:'定位精度不足，正在等待更新。',lost:'无法定位，请检查位置权限后重试。',off:'您已偏离路线。',reroute:'从这里重新规划',retry:'重试',arrived:'已到达目的地',done:'完成',next:'下一步',left:'剩余',min:'分钟',error:'暂时无法获取步行路线。',missing:'此路线暂无坐标数据。',map:'地图暂不可用。',close:'关闭步行导航',follow:'请沿地图上的步行路线前进。',sample:'本地预览',current:'当前位置',route:'步行路线'},
    'ZH-HANT':{walk:'步行',gps:'從目前位置出發',loading:'正在搜尋步行路線…',start:'開始步行',stop:'結束導航',options:'其他路線',waiting:'正在取得目前位置…',weak:'定位精確度不足，正在等待更新。',lost:'無法定位，請檢查位置權限後重試。',off:'您已偏離路線。',reroute:'從這裡重新規劃',retry:'重試',arrived:'已抵達目的地',done:'完成',next:'下一步',left:'剩餘',min:'分鐘',error:'暫時無法取得步行路線。',missing:'這條路線暫無座標資料。',map:'暫時無法使用地圖。',close:'關閉步行導航',follow:'請沿著地圖上標示的步行路線前進。',sample:'本機預覽',current:'目前位置',route:'步行路線'}
  };
  let trip, watch = null, fixTimer, objects = [], translationId = 0;
  const t = () => strings[currentLang];
  // OSM entrance node 10621586186 is shared by the cathedral and its bell tower.
  // Way 617920672 is the mapped footway. Its ends are distinct from the doorway and the API endpoint.
  const cathedralDoor = [126.9871697,37.5635097];
  const cathedralFootway = [[126.9868036,37.5636448],[126.9871389,37.5635319]];
  const entranceText = {
    EN:{door:'Entrance',end:'Route end',note:m=>`B marks the route end. The bell-tower entrance is about ${m} m from B in a straight line.`,path:'The orange dashes mark the courtyard footway toward the bell tower.',sign:'Follow the signs to the main cathedral and look for the doorway under the bell tower.',near:'You are near the bell-tower entrance. Check the doorway in front of you.',approach:'The route ends here. Continue on foot to the bell-tower entrance.',distance:m=>`About ${m} m to the entrance · straight-line estimate`,confirm:'I’m at the entrance',confirmed:'Arrival at the entrance confirmed',map:'Entrance map'},
    JA:{door:'入口',end:'経路の終点',note:m=>`Bは経路の終点です。鐘楼下の入口はBから直線で約${m}mです。`,path:'オレンジ色の破線は鐘楼に向かう広場の歩道です。',sign:'大聖堂の案内標識に従い、鐘楼下の扉を確認してください。',near:'鐘楼の入口付近です。目の前の扉を確認してください。',approach:'ここで経路は終了です。鐘楼下の入口まで歩いてください。',distance:m=>`入口まで直線で約${m}m`,confirm:'入口に着きました',confirmed:'入口への到着を確認しました',map:'入口の地図'},
    'ZH-HANS':{door:'入口',end:'路线终点',note:m=>`B 是路线终点。钟楼下的入口距 B 直线约 ${m} 米。`,path:'橙色虚线表示穿过广场、通往钟楼的人行道。',sign:'请沿主教堂指示牌步行，留意钟楼下的门。',near:'您已接近钟楼入口，请确认眼前的门。',approach:'路线到此结束，请继续步行至钟楼下的入口。',distance:m=>`距入口直线约 ${m} 米`,confirm:'我已到达入口',confirmed:'已确认到达入口',map:'入口地图'},
    'ZH-HANT':{door:'入口',end:'路線終點',note:m=>`B 是路線終點，距離鐘樓下方的入口直線約 ${m} 公尺。`,path:'橘色虛線標示穿越廣場、通往鐘樓的步道。',sign:'請跟著主教座堂的指標前進，留意鐘樓下方的入口。',near:'您已接近鐘樓入口，請確認眼前的門。',approach:'路線到此結束，請繼續步行至鐘樓下方的入口。',distance:m=>`距入口直線約 ${m} 公尺`,confirm:'我已抵達入口',confirmed:'已確認抵達入口',map:'入口地圖'}
  };
  const doorCopy = () => entranceText[currentLang];
  function doorIcon() {
    return {content:'<span class="door-pin">◆ '+doorCopy().door+'</span>',anchor:new naver.maps.Point(6,12)};
  }
  function focusApproach(s) {
    if (!s.finalApproach) {
      const map=guideHome.walkingMap();
      if (map) {
        const bounds=new naver.maps.LatLngBounds();
        for (const [lng,lat] of [s.shape.segments.at(-1).end,s.door,[s.fix.coords.longitude,s.fix.coords.latitude]]) {
          bounds.extend(new naver.maps.LatLng(lat,lng));
        }
        map.fitBounds(bounds,{top:38,right:95,bottom:45,left:48});
        if (map.getZoom()>19) map.setZoom(19);
      }
    }
    s.finalApproach=true;s.state='approach';
  }
  function clearMap() { objects.forEach(item=>item.setMap(null)); objects=[]; }
  function stopWatching() {
    clearTimeout(fixTimer);
    if (watch !== null) navigator.geolocation.clearWatch(watch);
    watch = null;
  }
  function close(restore=true) {
    if (!trip) return;
    trip.request?.abort();
    trip=null;
    stopWatching();
    clearMap();
    guideHome.showPinLabel();
    $('explorer').classList.remove('walking');
    $('walkCard').hidden=true;
    guideHome.showMarkers(true);
    if (restore) guideHome.restoreCard();
  }
  function draw(s) {
    const maps = naver.maps, map = guideHome.walkingMap();
    if (!map) return false;
    clearMap();
    const bounds = new maps.LatLngBounds();
    const paths = [];
    for (const step of s.data.steps) {
      if (!step.points?.length) continue;
      const path = step.points.map(([lng,lat]) => new maps.LatLng(lat,lng));
      path.forEach(p=>bounds.extend(p));
      if (path.length > 1) paths.push(path);
    }
    for (const [color,width,z] of [['#ffffff',9,2],['#007b6c',5,3]]) {
      for (const path of paths) objects.push(new maps.Polyline({map,path,strokeColor:color,strokeWeight:width,strokeOpacity:1,zIndex:z,clickable:false}));
    }
    const end=s.shape.segments.at(-1).end;
    for (const [point,icon,label] of [[s.shape.segments[0].start,'A',t().walk],[end,'B',s.door ? doorCopy().end : s.target.displayName]]) {
      objects.push(new maps.Marker({map,position:new maps.LatLng(point[1],point[0]),title:label,zIndex:200,
        icon:{content:'<span class="walk-pin">'+icon+'</span>',anchor:new maps.Point(12,12)}}));
    }
    if (s.door) {
      const position=new maps.LatLng(s.door[1],s.door[0]);
      bounds.extend(position);
      s.doorMarker=new maps.Marker({map,position,title:doorCopy().door,icon:doorIcon(),zIndex:210});
      objects.push(s.doorMarker);
      if (s.showFootway) {
        const path=cathedralFootway.map(([lng,lat])=>new maps.LatLng(lat,lng));
        objects.push(new maps.Polyline({map,path,strokeColor:'#a74615',strokeWeight:4,strokeStyle:'shortdash',zIndex:4,clickable:false}));
      }
    }
    updatePinLabel(s);
    map.fitBounds(bounds,{top:56,right:currentLang==='ZH-HANT' && s.target.hantName ? Math.min(150,map.getSize().width/3) : 38,bottom:38,left:38});
    return true;
  }
  function updatePinLabel(s) {
    const end=s.shape?.segments.at(-1).end;
    const [lng,lat]=end || [s.target.lng,s.target.lat];
    guideHome.showPinLabel(s.target.hantName,lng,lat,Boolean(end));
  }
  function render() {
    const s=trip;
    if (!s) return;
    const text=t(), door=doorCopy();
    $('explorer').classList.add('walking');
    $('guideUtilities').hidden=$('placeCard').hidden=true;
    $('walkCard').hidden=false;
    $('walkClose').setAttribute('aria-label',text.close);
    $('walkOrigin').textContent=text.walk+' · '+(s.fromGPS?text.gps:nationwide.copy().fromPoint);
    $('walkTitle').textContent=s.target.displayName;
    $('walkOptions').textContent=transitText().maps;
    $('walkChange').hidden=s.following || s.state==='loading';
    $('walkLocate').textContent=i18n[currentLang].locationCta;
    $('walkLocate').hidden=s.fromGPS || !['missing','error'].includes(s.state);
    let instruction=text[s.state] || '',metric='',next='';
    if (s.state==='error' && s.localKeyMissing) instruction={
      EN:'Local preview: configure the Kakao REST key, or preview Myeongdong Station to Myeongdong Cathedral.',
      JA:'ローカルプレビューではカカオのキーを設定するか、明洞駅から明洞聖堂までの経路を選んでください。',
      'ZH-HANS':'本地预览需配置 Kakao 密钥，或选择明洞站到明洞圣堂的示例路线。',
      'ZH-HANT':'本機預覽需設定 Kakao 金鑰，或選擇從明洞站前往明洞聖堂的範例路線。'
    }[currentLang];
    if (s.shape) {
      const fraction=Math.max(0,1-s.progress/s.shape.length);
      const dist=Math.round(s.data.summary.distance*fraction);
      metric=Math.max(s.state==='arrived'?0:1,Math.ceil(s.data.summary.duration*fraction/60))+' '+text.min+' · '+fmtDist(dist);
      if (s.following) metric+=' '+text.left;
      const index=s.shape.segments.find(seg=>seg.at+seg.size>s.progress+0.3)?.stepIndex ?? s.shape.segments.at(-1).stepIndex;
      const englishPreview = s.data.source === 'osm-public-preview' && currentLang === 'EN';
      const say = i => englishPreview ? s.data.steps[i]?.guidance : s.translated[i];
      if (s.state==='preview' || s.state==='moving') {
        instruction=say(index) || text.follow;
        if (say(index+1)) next=text.next+' · '+fmtDist(Math.max(0,Math.round(s.shape.ends[index]-s.progress)))+' · '+say(index+1);
      }
    }
    if (s.finalApproach) {
      metric=s.state==='approach' && !s.nearDoor ? door.distance(Math.round(s.doorDistance)) : '';
      if (s.state==='approach') instruction=s.nearDoor ? door.near : door.approach;
      if (s.state==='arrived') instruction=door.confirmed;
      if (s.state!=='arrived' && !s.nearDoor) next=door.sign;
    }
    const note=$('walkEntranceNote');
    note.hidden=!(s.door && s.shape && s.state!=='arrived' && (!s.finalApproach || (s.showFootway && !s.nearDoor)));
    if (!note.hidden) note.textContent=s.finalApproach ? door.path : door.note(Math.round(s.endGap))+(s.showFootway ? ' '+door.path : '');
    $('walkMetric').textContent=metric;
    if ($('walkInstruction').textContent!==instruction) $('walkInstruction').textContent=instruction;
    $('walkNext').textContent=next;
    const action=$('walkAction');
    action.disabled=s.state==='loading' || (s.finalApproach && s.state==='approach' && !s.nearDoor);
    const key={preview:'start',waiting:'stop',moving:'stop',weak:'stop',off:'reroute',lost:'retry',arrived:'done',loading:'loading',error:'retry',missing:'retry',map:'retry'}[s.state];
    action.textContent=s.finalApproach && s.state!=='arrived' ? door.confirm : text[key];
    const credit=$('walkCredit');
    credit.replaceChildren();
    if (['map','error','missing'].includes(s.state)) {
      const fallback=document.createElement('a');
      fallback.href=kakaoWebRouteUrl('walk',{...s.target,origin:{gps:s.fromGPS}},s.origin[1],s.origin[0]);
      fallback.textContent=i18n[currentLang].routeTryWeb;
      fallback.target='_blank';fallback.rel='noopener noreferrer';
      credit.append(fallback);
    } else if (s.data?.source==='osm-public-preview') {
      const link=document.createElement('a');
      link.href='https://www.openstreetmap.org/copyright';link.target='_blank';link.rel='noopener';
      link.textContent='© OpenStreetMap contributors';
      credit.append(text.sample+' · OSRM · ',link);
    } else if (s.data) credit.textContent=text.route+' · KakaoMap';
    if (s.data && s.door) {
      const link=document.createElement('a');
      link.href='https://www.openstreetmap.org/node/10621586186';link.target='_blank';link.rel='noopener';
      link.textContent=door.map+' © OpenStreetMap contributors';
      credit.append(' · ',link);
    }
  }
  async function translate(s) {
    const id=++translationId;
    s.translated=[];
    render();
    if (!s.data || (s.data.source === 'osm-public-preview' && currentLang === 'EN')) return;
    const steps=s.data.steps;
    for (let offset=0;offset<steps.length;offset+=12) {
      if (trip!==s || id!==translationId) return;
      const chunk=steps.slice(offset,offset+12);
      const texts=chunk.map(it=>it.guidance || ' ').map(v=>v.slice(0,200));
      try {
        const lines=await deepLTranslate(texts);
        if (trip!==s || id!==translationId) return;
        lines.forEach((line,i)=>{
          if (line && !/\p{Script=Hangul}/u.test(line)) s.translated[offset+i]=line;
        });
        render();
      } catch { return; }
    }
  }
  async function request(s, origin, fromGPS) {
    s.request?.abort();
    const controller = new AbortController();
    let timedOut=false;
    const timeout=setTimeout(()=>{timedOut=true;controller.abort();},22000);
    s.request=controller;
    ++translationId;
    clearMap();
    Object.assign(s,{origin,fromGPS,state:'loading',data:null,shape:null,translated:[],progress:0,lastMatched:0,localKeyMissing:false,finalApproach:false,doorMarker:null,nearDoor:false});
    updatePinLabel(s);
    render();
    const destination=s.door || [s.target.lng,s.target.lat];
    const params=new URLSearchParams({mode:'walk',geometry:'1',start_x:origin[0],start_y:origin[1],end_x:destination[0],end_y:destination[1],name:s.target.nameKo || s.target.displayName});
    try {
      const url=(document.documentElement.dataset.walkEndpoint || WORKER_BASE+'/api/kakao-route')+'?'+params;
      const res=await fetch(url,{signal:controller.signal,cache:'no-store'});
      const data=await res.json();
      if (trip!==s || s.request!==controller) return;
      if (!res.ok) {
        if (['SAME_POINT','EQUAL_POINTS'].includes(data.status)) {
          close(false);
          nationwide.pickStart(s.target,point=>open(s.target,point),()=>guideHome.restoreCard(),
            {lng:origin[0],lat:origin[1]});
          return;
        }
        s.localKeyMissing=document.documentElement.hasAttribute('data-walk-endpoint') && data.error==='Local Kakao key required for this route.';
        throw Error('route');
      }
      const shape=walkGeometry.prepare(data);
      if (!shape) { stopWatching(); s.following=false; s.state='missing'; render(); return; }
      Object.assign(s,{data,shape,state:s.following?'moving':'preview'});
      if (s.door) {
        const end=shape.segments.at(-1).end;
        s.endGap=walkGeometry.distance(end,s.door);
        s.showFootway=walkGeometry.distance(end,cathedralFootway[0])<=8;
      }
      if (!guideHome.walkingMap() || !draw(s)) { stopWatching(); s.following=false; s.state='map'; }
      else if (s.following && s.fix) updateFix(s,s.fix);
      render();
      if (data.source!=='osm-public-preview' || currentLang!=='EN') translate(s);
    } catch {
      if (trip!==s || s.request!==controller || (controller.signal.aborted && !timedOut)) return;
      stopWatching();s.following=false;s.state='error';render();
    } finally { clearTimeout(timeout); }
  }
  function open(target, origin = nationwide.routeGps()) {
    close(false);
    if (!origin || nationwide.samePoint(origin,target)) {
      nationwide.pickStart(target, point=>open(target,point), ()=>guideHome.restoreCard(),origin);
      return;
    }
    const s=trip={target:{...target},following:false,door:String(target.kakaoId)==='10327558' ? cathedralDoor : null};
    guideHome.showMarkers(false);
    request(s,[origin.lng,origin.lat],Boolean(origin.gps));
    $('walkCard').scrollTop=0;
    $('walkClose').focus({preventScroll:true});
  }
  $('walkChange').onclick=()=>{
    const s=trip;
    if (!s || s.following) return;
    const start={lat:s.origin[1],lng:s.origin[0]};
    nationwide.pickStart(s.target, point=>open(s.target,point), ()=>{
      if (s.shape) draw(s);
      else guideHome.center(s.target.lat,s.target.lng);
    },start);
  };
  function armTimeout(s) {
    clearTimeout(fixTimer);
    fixTimer=setTimeout(()=>{ if (trip===s && s.following && s.state!=='loading') {s.state='weak';render();} },20000);
  }
  function updateFix(s,fix) {
    if (trip!==s || !s.following || s.state==='arrived') return;
    const {latitude,longitude,accuracy}=fix.coords;
    const time=fix.timestamp;
    if (!nationwide.valid({lat:latitude,lng:longitude}) || !Number.isFinite(time) || time < Date.now()-20000 || !Number.isFinite(accuracy) || accuracy>35) {
      if (s.state!=='loading') { s.state='weak';render(); }
      return;
    }
    if (s.fix && time<s.fix.timestamp) return;
    s.fix=fix;
    armTimeout(s);
    const p=[longitude,latitude];
    guideHome.position(latitude,longitude,false);
    if (!s.finalApproach) guideHome.center(latitude,longitude,Math.max(16,guideHome.walkingMap()?.getZoom() || 16));
    if (s.state==='loading') return;
    if (s.needsStart) {
      s.needsStart=false;
      if (!s.fromGPS || walkGeometry.distance(s.origin,p)>25) {
        // Fetch from the first live fix, even when the preview origin was nearby.
        request(s,p,true);
        return;
      }
    }
    if (!s.shape) return;
    if (s.door) {
      s.doorDistance=walkGeometry.distance(p,s.door);
      s.nearDoor=accuracy<=12 && s.doorDistance<=12;
      if (s.finalApproach || s.nearDoor) {
        focusApproach(s);render();return;
      }
    }
    const advance=s.lastMatched?Math.max(45,(time-s.lastMatched)/1000*3+accuracy):75;
    const best=walkGeometry.match(s.shape,p,s.progress,advance);
    if (!best || best.offset>Math.max(25,accuracy)) {s.state='off';render();return;}
    s.progress=Math.max(s.progress,best.progress);
    s.lastMatched=time;
    s.state='moving';
    const end=s.shape.segments.at(-1).end;
    if (s.shape.length-s.progress<14 && accuracy<=20 && walkGeometry.distance(p,end)<14) {
      s.progress=s.shape.length;
      if (s.door) focusApproach(s);
      else {s.state='arrived';stopWatching();}
    }
    render();
  }
  function watchTrip(s) {
    stopWatching();
    s.following=true;s.needsStart=true;s.state='waiting';s.fix=null;render();
    const lost=()=>{ if (trip!==s) return; s.request?.abort();stopWatching();s.following=false;s.state='lost';render(); };
    if (!navigator.geolocation) {lost();return;}
    armTimeout(s);
    watch=navigator.geolocation.watchPosition(fix=>updateFix(s,fix),err=>{
      if (err.code===1) lost();
      else if (trip===s && s.state!=='loading') {s.state='weak';render();}
    },{enableHighAccuracy:true,maximumAge:0,timeout:15000});
  }
  $('walkClose').onclick=()=>close();
  $('walkLocate').onclick=()=>watchTrip(trip);
  $('walkOptions').onclick=()=>openOtherMaps(trip.target);
  $('walkTransit').onclick=()=>{
    const s=trip;
    if (!s) return;
    const origin = s.following && s.fix && Date.now()-s.fix.timestamp < 20000
      ? {lat:s.fix.coords.latitude,lng:s.fix.coords.longitude,gps:true}
      : {lat:s.origin[1],lng:s.origin[0],gps:s.fromGPS};
    close();
    loadInternalRoute('traffic',origin,s.target);
  };
  $('walkAction').onclick=()=>{
    const s=trip;
    if (!s) return;
    if (s.finalApproach && s.state!=='arrived') {
      stopWatching();s.following=false;s.state='arrived';render();
    }
    else if (s.state==='off' && s.fix && s.fix.timestamp>=Date.now()-20000) request(s,[s.fix.coords.longitude,s.fix.coords.latitude],true);
    else if (['preview','lost','off'].includes(s.state)) watchTrip(s);
    else if (['error','map','missing'].includes(s.state)) request(s,s.origin,s.fromGPS);
    else close();
  };
  window.addEventListener('pagehide',()=>close());
  return {open,close,active:()=>Boolean(trip),language:()=>{if (trip) {
    updatePinLabel(trip);
    if (trip.doorMarker) {trip.doorMarker.setTitle(doorCopy().door);trip.doorMarker.setIcon(doorIcon());}
    translate(trip);
  }}};
})();
