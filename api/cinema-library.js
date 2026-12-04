// Only this protected review branch has the sensitive metadata variable.
// The production deployment has neither the variable nor access to this endpoint.
export default function handler(req,res){
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  res.setHeader('Vary','Cookie');
  if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='cinema-of-words-preview'){
    return res.status(404).json({error:'Not found'});
  }
  if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
  if(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'&&req.headers['sec-fetch-site']!=='none')return res.status(403).json({error:'Forbidden'});
  try{
    const documents=JSON.parse(process.env.CINEMA_PRIVATE_LIBRARY_SNAPSHOT||'null');
    if(!Array.isArray(documents))return res.status(503).json({error:'Preview library unavailable'});
    return res.status(200).json({documents});
  }catch{return res.status(503).json({error:'Preview library unavailable'});}
}
