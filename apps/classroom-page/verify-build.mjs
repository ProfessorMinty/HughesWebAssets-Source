import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';

// This verifies renderer compatibility and immutable bytes. It does not research a
// topic, call a model, publish content, or establish browser/Edublogs acceptance.
const here=dirname(fileURLToPath(import.meta.url));
const repository=resolve(here,'../..');
const builder=join(here,'build/build.mjs');
const scratch=await mkdtemp(join(tmpdir(),'hrv-classroom-renderer-'));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const results=[];
const preserved=JSON.parse(await readFile(join(here,'fixtures/legacy-release-digests.json'),'utf8'));
const raster=JSON.parse(await readFile(join(here,'fixtures/synthetic-raster.json'),'utf8'));
const rasterBytes=Buffer.from(raster.bytesBase64,'base64');
assert.equal(hash(rasterBytes),raster.sha256,'The offline raster must match its declared bytes.');
assert.deepEqual([...rasterBytes.subarray(0,8)],[137,80,78,71,13,10,26,10]);
assert.equal(rasterBytes.readUInt32BE(16),raster.width);assert.equal(rasterBytes.readUInt32BE(20),raster.height);
const run=(source,revision,target,host)=>JSON.parse(execFileSync(process.execPath,
	[builder,source,String(revision),target,...(host ? [host] : [])],{encoding:'utf8'}));
try {
	const oldSource=join(here,'pages/73c66b8a-7c4f-4d31-971a-ab1e19a24965/revisions/2/source.json');
	const oldManifest=await readFile(join(repository,'releases/classroom-page/73c66b8a-7c4f-4d31-971a-ab1e19a24965/studio-r2/release.json'));
	const expected=JSON.parse(oldManifest);
	const legacy=join(scratch,'legacy');
	const legacyBuild=run(oldSource,2,legacy,expected.hostId);
	assert.equal(legacyBuild.releaseSha256,preserved.releases['existing-published-source-r2']);
	for (const file of expected.artifacts) {
		const bytes=await readFile(join(legacy,file.path));
		assert.equal(bytes.length,file.bytes);assert.equal(hash(bytes),file.sha256);
	}
	assert.deepEqual(await readFile(join(legacy,'release.json')),oldManifest);
	results.push({fixture:'existing-published-source-r2',exactLegacyBytes:true,...legacyBuild});
	for (const name of ['post-v2','museum-page-v3','museum-post-v3','rich-page-v4','rich-post-v4']) {
		const sourcePath=join(here,'fixtures',name+'.source.json');
		const source=JSON.parse(await readFile(sourcePath,'utf8'));
		const output=join(scratch,name);
		const result=run(sourcePath,1,output);
		if (preserved.releases[name]) assert.equal(result.releaseSha256,preserved.releases[name],name+' legacy release bytes changed');
		assert.deepEqual(run(sourcePath,1,output),result);
		const manifest=JSON.parse(await readFile(join(output,'release.json'),'utf8'));
		for (const file of manifest.artifacts) {
			const bytes=await readFile(join(output,file.path));
			assert.equal(bytes.length,file.bytes);assert.equal(hash(bytes),file.sha256);
		}
		const fragment=await readFile(join(output,'story.html'),'utf8');
		if (source.page.nativeKind === 'post') {
			assert.equal(manifest.nativeKind,'post');assert.match(fragment,/data-native-kind="post"/);
			assert.doesNotMatch(fragment,/body\.page/);
		}
		if (source.data.experience) {
			assert.equal(manifest.schemaVersion,source.data.schemaVersion);
			assert.ok(fragment.includes('data-experience="museum-v'+source.data.experience.version+'"'));
			assert.match(fragment,/html\[data-hrv-effects="reduced"\]/);
			assert.doesNotMatch(fragment,/<script|prefers-reduced-motion/);
			assert.equal((fragment.match(/data-station-layout="/g)??[]).length,3);
		}
		if (source.data.schemaVersion === '4.0') {
			for (const block of source.data.sections)
				assert.equal(fragment.split('data-creator-section="'+block.id+'"').length-1,1,'Each saved block renders once: '+block.id);
			const visual=source.data.sections.find(block=>block.type === 'visual');
			assert.equal(visual.media.sha256,raster.sha256);assert.equal(visual.media.width,raster.width);assert.equal(visual.media.height,raster.height);
			assert.match(fragment,/<figure class="lw-sourced-visual" data-visual-role="educational-diagram"/);
			assert.ok(fragment.includes('src="'+visual.media.url+'"'));
			assert.ok(fragment.includes('data-asset-sha256="'+raster.sha256+'"'));
			assert.ok(fragment.includes('id="lw-visual-'+visual.id+'-'+visual.annotations[0].id+'"'));
			for (const mode of ['tabs','reveals','comparison']) assert.ok(fragment.includes('data-panel-mode="'+mode+'"'));
			for (const block of source.data.sections.filter(block=>block.type === 'panels'))
				for (const panel of block.panels) assert.ok(fragment.includes(panel.body));
			assert.match(fragment,/--lw-span:7/);assert.match(fragment,/--lw-span:5/);assert.match(fragment,/grid-column:1\/-1/);
			assert.match(fragment,/Synthetic renderer raster swatch/);assert.match(fragment,/Sources &amp; credits/);
			assert.doesNotMatch(fragment,/<(?:svg|canvas|script)\b|\bon(?:click|load|error)=/i);
			for (const motion of ['float','sway','orbit','drift']) assert.ok(fragment.includes('data-motion="'+motion+'"'));
			// Verify schema/ownership failures through the standalone binary, not a separately imported app schema.
			for (const [label,mutate] of [
				['unsupported-content-version',value=>{value.data.schemaVersion='5.0';}],
				['svg-in-place-of-raster',value=>{value.data.sections.find(block=>block.type==='visual').media.url='https://example.org/drawing.svg';}],
				['cross-station-placement',value=>{value.data.experience.stations[0].placements[0].blockId=value.data.sections.find(block=>block.type==='panels'&&block.mode==='reveals').id;}],
				['duplicate-section-id',value=>{value.data.sections[1].id=value.data.sections[0].id;}],
			]) {
				const invalid=structuredClone(source);mutate(invalid);
				const invalidPath=join(scratch,name+'-'+label+'.json');await writeFile(invalidPath,JSON.stringify(invalid));
				const rejected=spawnSync(process.execPath,[builder,invalidPath,'1',join(scratch,name+'-'+label)],{encoding:'utf8'});
				assert.notEqual(rejected.status,0,'Standalone builder accepted '+label);
			}
		}
		const altered=join(scratch,name+'-altered.json');
		await writeFile(altered,JSON.stringify({...source,data:{...source.data,title:'Different immutable bytes'}}));
		const refused=spawnSync(process.execPath,[builder,altered,'1',output],{encoding:'utf8'});
		assert.notEqual(refused.status,0);
		assert.equal(hash(await readFile(join(output,'release.json'))),result.releaseSha256);
		results.push({fixture:name,synthetic:true,immutableRetryVerified:true,
			...(preserved.releases[name]?{exactLegacyBytes:true}:{}),
			...(source.data.schemaVersion==='4.0'?{richContentVersion:'4.0',structuredRasterAndPanelsVerified:true,invalidSourcesRejected:4}:{}),...result});
	}
	// Use only this repository's synthetic raster. These player URLs are serialized without network access.
	const edited=JSON.parse(await readFile(join(here,'fixtures/rich-page-v4.source.json'),'utf8'));
	const visual=edited.data.sections.find(section=>section.type==='visual');
	const originalMarkers=structuredClone(visual.annotations);
	const fixtureId=edited.page.id.split('classroom-')[1];
	const imageUrl='https://cdn.nlightlabs.com/hrv/classroom/'+fixtureId+'/'+raster.sha256+'.png';
	visual.media={...visual.media,url:imageUrl,credit:{title:'Synthetic replacement',creator:'Fixture author',sourceUrl:imageUrl,license:'Fixture permission'},
		reuseEvidence:{kind:'documented-permission',note:'Evidence retained in the private authoring record.'}};
	const panel=edited.data.sections.find(section=>section.type==='panels').panels.find(entry=>entry.media);
	panel.media={...visual.media,alt:'Synthetic panel replacement'};
	const videos=[
		['YouTube','https://www.youtube.com/watch?v=abcdefghijk','https://www.youtube-nocookie.com/embed/abcdefghijk'],
		['Vimeo','https://vimeo.com/123456789','https://player.vimeo.com/video/123456789'],
		['External player','https://video.example.org/embed/fixture','https://video.example.org/embed/fixture'],
		['Direct file','https://media.example.org/fixture.mp4','https://media.example.org/fixture.mp4'],
	];
	// The first video takes the place and identity of the existing ordinary text block.
	const blockIndex=edited.data.sections.findIndex(section=>section.type==='paragraph');
	const blockId=edited.data.sections[blockIndex].id;
	videos.forEach(([label,url],index)=>{
		const id=index===0?blockId:'53e954e9-8df1-48ef-98d9-76000000000'+index;
		const block={type:'video',id,text:'Synthetic '+label,url};
		if (index===0) edited.data.sections[blockIndex]=block;
		else edited.data.sections.push(block);
	});
	const editedPath=join(scratch,'edited-media.json'),target=join(scratch,'edited-media');
	await writeFile(editedPath,JSON.stringify(edited));
	const mediaBuild=run(editedPath,1,target);
	assert.deepEqual(run(editedPath,1,target),mediaBuild);
	const pageHtml=await readFile(join(target,'story.html'),'utf8');
	const emitted=JSON.parse(await readFile(join(target,'source.json'),'utf8'));
	const newVisual=emitted.data.sections.find(section=>section.id===visual.id);
	assert.equal(newVisual.media.url,imageUrl);
	assert.deepEqual(newVisual.annotations,originalMarkers);
	assert.equal(emitted.data.sections[blockIndex].id,blockId);
	assert.equal(emitted.data.sections[blockIndex].type,'video');
	assert.ok(pageHtml.includes('src="'+imageUrl+'"'));
	assert.ok(pageHtml.includes('Synthetic panel replacement'));
	assert.ok(pageHtml.includes('Synthetic replacement'));
	for (const [, ,src] of videos) assert.ok(pageHtml.includes('src="'+src+'"'));
	assert.match(pageHtml,/<video controls playsinline preload="none"[^>]*fixture\.mp4/);
	assert.match(pageHtml,/<iframe [^>]*sandbox="allow-scripts allow-presentation"[^>]*video\.example\.org\/embed\/fixture/);
	assert.ok(!pageHtml.includes('/api/page-creator/handoffs/media/'));
	results.push({fixture:'synthetic-editor-media',synthetic:true,immutableRetryVerified:true,
		uploadedPhotoAndPanel:true,annotationsPreserved:true,blockPositionAndIdPreserved:true,videoPlayers:videos.map(([label])=>label),...mediaBuild});
	// Rebuild a classroom project after a second update using only its repository source.
	const example=JSON.parse(await readFile(join(here,'fixtures/post-v2.source.json'),'utf8'));
	const {nativeKind,...page}=example.page;
	const exercise={...example,page,data:{...example.data,title:'Practice plant project',classroomStory:'exploration',
		sections:[{id:'10000000-0000-4000-8000-000000000000',type:'heading',text:'Plant observations'}]}};
	const datedUpdate=(date,title,answer,n)=>[
		{id:'20000000-0000-4000-8000-'+n.padStart(12,'0'),type:'heading',text:title,updateDate:date},
		{id:'30000000-0000-4000-8000-'+n.padStart(12,'0'),type:'paragraph',text:answer}
	];
	async function storyBuild(source,version,name) {
		const input=join(scratch,name+'.json'), output=join(scratch,name);
		await writeFile(input,JSON.stringify(source));
		const result=run(input,version,output);
		assert.deepEqual(run(input,version,output),result);
		return {result,html:await readFile(join(output,'story.html'),'utf8')};
	}
	const firstUpdate=datedUpdate('2026-04-09','First measurement','Height: 2 cm','1');
	exercise.data.sections.push(...firstUpdate);
	const first=await storyBuild(exercise,1,'first-observation');
	assert.match(first.html,/<p class="lw-kicker">Exploration<\/p>/);
	exercise.data.sections.splice(1,0,...datedUpdate('2026-04-16','Second measurement','Height: 4 cm','2'));
	const next=await storyBuild(exercise,2,'second-observation');
	assert.equal(first.result.page,next.result.page);
	assert.notEqual(first.result.releaseSha256,next.result.releaseSha256);
	for(const value of ['datetime="2026-04-09"','datetime="2026-04-16"','Height: 2 cm','Height: 4 cm']) assert.ok(next.html.includes(value));
	assert.ok(next.html.indexOf('Height: 4 cm')<next.html.indexOf('Height: 2 cm'));
	results.push({fixture:'exploration-dated-updates',synthetic:true,ordinaryRevision:true,stableIdentity:true,
		previousEntryRetained:true,immutableRetryVerified:true,...next.result});
	const weekly={...exercise,data:{...exercise.data,title:'Weekly plant learning',classroomStory:'twwl',
		sections:exercise.data.sections.slice(0,1)}};
	const recap=await storyBuild(weekly,1,'weekly-learning');
	assert.match(recap.html,/<p class="lw-kicker">This Week We Learned<\/p>/);
	assert.doesNotMatch(recap.html,/<time datetime=/);
	for(const [name,invalid] of [
		['weekly-with-journal',{...weekly,data:{...weekly.data,sections:exercise.data.sections}}],
		['post-with-classroom-story',{...weekly,page:example.page}],
		['private-planning-in-public-source',{...exercise,data:{...exercise.data,explorationUpdateNotes:'Teacher-only setup'}}]
	]) {
		const input=join(scratch,name+'.json');
		await writeFile(input,JSON.stringify(invalid));
		assert.notEqual(spawnSync(process.execPath,[builder,input,'1',join(scratch,name)]).status,0,name);
	}
	results.push({fixture:'weekly-learning',synthetic:true,noManufacturedUpdates:true,invalidSourcesRejected:3,...recap.result});
	// The teacher's plan is private. The public repository rebuilds only the resulting exhibit blocks.
	const stations=structuredClone(example.data.sections.slice(0,4));
	assert.deepEqual(stations.map(section=>section.type),['heading','paragraph','heading','paragraph']);
	stations[0].text='Inside the lens'; stations[1].text='Compare the two images.';
	stations[2].text='At the slide table'; stations[3].text='Look closely at the specimen.';
	for (const story of ['exploration','twwl']) {
		const data={...example.data,classroomStory:story,exhibitPresentation:'museum',sections:stations};
		const source={...example,page,data};
		const initial=await storyBuild(source,1,'exhibit-'+story);
		assert.match(initial.html,/<article [^>]*data-exhibit-presentation="museum"/);
		assert.match(initial.html,/aria-label="Exhibit stations"/);
		assert.equal((initial.html.match(/<section class="lw-chapter lw-exhibit-station"/g)??[]).length,2);
		for (const heading of [stations[0],stations[2]]) {
			assert.ok(initial.html.includes('href="#lw-chapter-'+heading.id+'"'));
			assert.ok(initial.html.includes('id="lw-chapter-'+heading.id+'"'));
		}
		const changed=structuredClone(source);
		changed.data.sections[3].text='The class saw a branching pattern.';
		const later=await storyBuild(changed,2,'revised-exhibit-'+story);
		assert.notEqual(initial.result.releaseSha256,later.result.releaseSha256);
		assert.equal(initial.result.page,later.result.page);
		assert.ok(later.html.includes(stations[1].text));
		assert.ok(later.html.includes(changed.data.sections[3].text));
		assert.ok(!later.html.includes(stations[3].text));
		for (const [label,privateField] of Object.entries({activity:{handsOnActivity:'Private description'},tools:{activityUpdatePlan:{version:1,controls:[]}}})) {
			const privatePath=join(scratch,'reject-'+story+'-'+label+'.json');
			await writeFile(privatePath,JSON.stringify({...source,data:{...data,...privateField}}));
			assert.notEqual(spawnSync(process.execPath,[builder,privatePath,'1',join(scratch,'reject-'+story+'-'+label)]).status,0);
		}
		results.push({fixture:'standard-museum-'+story,synthetic:true,stableIdentity:true,linkedStations:2,
			privateFieldsRejected:2,immutableRetryVerified:true,...later.result});
	}
	console.log(JSON.stringify({verified:true,networkRequests:0,publicationPerformed:false,results},null,2));
} finally {
	// Only this process's freshly allocated temporary directory is removed.
	await rm(scratch,{recursive:true,force:true});
}
