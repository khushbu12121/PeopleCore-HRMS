import 'dotenv/config';
import { createApp } from './app';

const port = Number(process.env.PORT || 4100);
createApp().listen(port, () => {
  console.log(`PeopleCore API listening on http://localhost:${port}  (docs: /api/docs)`);
});
