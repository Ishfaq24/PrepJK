export function fields(pg){
  const get=key=>pg?"(state::jsonb->>'"+key+"')":"json_extract(state,'$."+key+"')";
  const result=key=>pg?"(state::jsonb->'result'->>'"+key+"')":get('result.'+key);
  return {test:get('testId'),revision:get('revision'),score:result('score'),accuracy:result('accuracy')};
}

export async function ranking(db,user,id){
  const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
  if(user.role!=='student')fail(403,'Student access required.');
  const row=await db.one('SELECT state FROM attempts WHERE owner=? AND id=?',user.id,id);
  if(!row)fail(404,'Attempt unavailable.');
  const a=JSON.parse(row.state);
  if(!a.result||a.practice||a.competition)fail(409,'Compare completed mock tests only.');
  const pg=db.dialect==='postgres';
  const {test,revision,score,accuracy}=fields(pg);
  const rows=await db.all(`WITH entries AS (
    SELECT a.owner,CAST(${score} AS NUMERIC) AS points,CAST(${accuracy} AS INTEGER) AS accuracy,
      ROW_NUMBER() OVER (PARTITION BY a.owner ORDER BY CAST(${score} AS NUMERIC) DESC,a.started,a.id) AS pick
    FROM attempts a JOIN users u ON u.id=a.owner
    WHERE u.role='student' AND ${test}=? AND ${revision}=? AND ${score} IS NOT NULL
  ), ranked AS (
    SELECT owner,points,accuracy,RANK() OVER (ORDER BY points DESC) AS place,
      ROW_NUMBER() OVER (ORDER BY points DESC,owner) AS position,
      COUNT(*) OVER () AS total,AVG(points) OVER () AS average,
      AVG(accuracy) OVER () AS mean_accuracy
    FROM entries WHERE pick=1
  ) SELECT * FROM ranked WHERE position<=20 OR owner=? ORDER BY position`,
    a.testId,pg?String(a.revision):a.revision,user.id);
  const mine=rows.find(r=>r.owner===user.id);
  if(!mine)fail(409,'Refresh your results.');
  const total=Number(mine.total);
  const minimum=5;
  if(total<minimum)return {total,minimum,revision:a.revision,attempt:a.result.score,best:{score:Number(mine.points)}};
  const describe=r=>({
    mine:r.owner===user.id,position:Number(r.position),rank:Number(r.place),
    score:Number(r.points),accuracy:Number(r.accuracy),
    percentile:Math.round(10000*(total-Number(r.place)+1)/total)/100
  });
  return {total,minimum,revision:a.revision,best:describe(mine),attempt:a.result.score,
    average:Number(Number(mine.average).toFixed(2)),meanAccuracy:Math.round(Number(mine.mean_accuracy)),
    top:Number(rows[0].points),leaders:rows.slice(0,20).map(describe)};
}
