import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const workerSource = await readFile(new URL('./index.js', import.meta.url), 'utf8');
const workerModuleUrl = `data:text/javascript;base64,${Buffer.from(workerSource).toString('base64')}`;
const { default: worker } = await import(workerModuleUrl);

const allowedOrigin = 'https://korea-guide.kr';
const passLimiter = { limit: async () => ({ success: true }) };
const baseEnv = {
  API_RATE_LIMITER: passLimiter,
  TRANSLATE_RATE_LIMITER: passLimiter,
};

async function call(path, init = {}, env = baseEnv) {
  const headers = new Headers(init.headers || {});
  if (!headers.has('Origin')) headers.set('Origin', allowedOrigin);
  return worker.fetch(new Request(`https://worker.test${path}`, { ...init, headers }), env);
}

{
  const response = await call('/health', { headers: { Origin: 'https://evil.example' } });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
}

{
  const response = await call('/api/naver-search?query=test&display=21');
  assert.equal(response.status, 400);
}

{
  const response = await call('/api/kakao-category?code=ZZ9&x=127&y=37&radius=2000&size=15');
  assert.equal(response.status, 400);
}

{
  const response = await call('/api/kakao-keyword?query=test&x=127&y=37&radius=20001&size=15');
  assert.equal(response.status, 400);
}

{
  const response = await call('/api/kakao-route?mode=car&start_x=127&start_y=37&end_x=127.1&end_y=37.1');
  assert.equal(response.status, 400);
}

{
  const response = await call('/api/kakao-route?mode=walk&start_x=0&start_y=0&end_x=127.1&end_y=37.1');
  assert.equal(response.status, 400);
}

{
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    status: 'OK',
    route: {
      properties: {
        totalDistance: 820,
        totalTime: 720,
        landingUrl: 'https://map.kakao.com/link/by/walk/example',
      },
      legs: [{
        steps: [{
          properties: {
            distance: 120,
            time: 90,
            guidance: '명동역 방향으로 직진',
            x: 126.98,
            y: 37.56,
          },
          path: { points: [[126.98, 37.56], [126.981, 37.5602]] },
        }],
      }],
    },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  try {
    const response = await call(
      '/api/kakao-route?mode=walk&start_x=126.978&start_y=37.5665&end_x=126.9863&end_y=37.561&name=Myeongdong',
      {},
      { ...baseEnv, KAKAO_REST_KEY: 'test-key' },
    );
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.mode, 'walk');
    assert.equal(data.summary.distance, 820);
    assert.equal(data.steps[0].guidance, '명동역 방향으로 직진');
    assert.equal('path' in data.steps[0], false);
    assert.equal('points' in data.steps[0], false);
    const geometry = await call(
      '/api/kakao-route?mode=walk&geometry=1&start_x=126.978&start_y=37.5665&end_x=126.9863&end_y=37.561',
      {}, { ...baseEnv, KAKAO_REST_KEY: 'test-key' },
    );
    assert.equal(geometry.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual((await geometry.json()).steps[0].points, [[126.98,37.56],[126.981,37.5602]]);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

{
  const response = await call('/api/deepl', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{invalid',
  });
  assert.equal(response.status, 400);
}

{
  const response = await call('/api/deepl', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: Array(25).fill('a'), target_lang: 'EN' }),
  });
  assert.equal(response.status, 400);
}

{
  const response = await call('/api/naver-search?query=test', {}, {
    ...baseEnv,
    API_RATE_LIMITER: { limit: async () => ({ success: false }) },
  });
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Retry-After'), '60');
}

{
  const response = await call('/api/deepl', {
    method: 'OPTIONS',
    headers: {
      Origin: allowedOrigin,
      'Access-Control-Request-Method': 'POST',
    },
  });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), allowedOrigin);
}

{
  const original = globalThis.fetch;
  const env = {...baseEnv, KAKAO_REST_KEY:'test'};
  let sent;
  globalThis.fetch = async url => {
    sent = new URL(url).searchParams;
    return Response.json({documents:[]});
  };
  try {
    const search = path => call('/api/kakao-' + path,{},env);
    assert.equal((await search('keyword?query=Busan&scope=national')).status,200);
    assert.equal(sent.get('sort'),'accuracy');
    for (const key of ['x','y','radius','rect']) assert.equal(sent.has(key),false);
    assert.equal((await search('category?code=SW8&x=129&y=35&radius=20000')).status,200);
    assert.equal(sent.get('category_group_code'),'SW8');
    assert.equal(sent.get('radius'),'20000');
    const area = 'category?scope=area&code=CE7&x=129&y=35&rect=';
    assert.equal((await search(area+'128.9,34.9,129.1,35.1')).status,200);
    assert.equal(sent.get('rect'),'128.9,34.9,129.1,35.1');
    assert.equal(sent.has('radius'),false);
    for (const rect of ['','1,2,3,4','128,34,127,36','128,34,128.1,35','128,34,129,NaN']) {
      assert.equal((await search(area+rect)).status,400);
    }
    assert.equal((await search('category?code=SW8&scope=national')).status,400);
    assert.equal((await search('keyword?query=food')).status,400);
  } finally {globalThis.fetch = original;}
}
{
  const original = globalThis.fetch;
  const env = {...baseEnv, KAKAO_REST_KEY:'test'};
  const route = {properties:{totalTime:1800,transfers:1},steps:[
    {properties:{type:'BUS',vehicles:[{name:'8'},{name:'30'},{name:'101'}],
      stops:[{name:'봉학초등학교'},{name:'중간 정류장'},{name:'태종대'}]}},
    {properties:{type:'WALKING',time:60}},
    {properties:{type:'SUBWAY',vehicles:[{name:'2호선'},{name:'2호선'}],
      stops:[{name:'못골'},{name:'해운대'}]}}
  ]};
  globalThis.fetch = async () => Response.json({status:'OK', routes:[route]});
  try {
    const get = () => call('/api/kakao-route?mode=traffic&start_x=129.04&start_y=35.115&end_x=129.16&end_y=35.158',{},env);
    const data = await (await get()).json();
    assert.equal(data.summary.transfers,1);
    const [bus,walk,rail] = data.steps;
    assert.deepEqual(bus.lines,['8','30','101']);
    assert.equal(bus.vehicle,'8');
    assert.equal(bus.startStop,'봉학초등학교');
    assert.equal(bus.endStop,'태종대');
    assert.equal(bus.stopCount,3);
    assert.deepEqual(walk.lines,[]);
    assert.deepEqual(rail.lines,['2호선']);
    route.steps = [];
    assert.equal((await get()).status,404);
  } finally {globalThis.fetch=original;}
}
console.log('Worker security tests passed.');
