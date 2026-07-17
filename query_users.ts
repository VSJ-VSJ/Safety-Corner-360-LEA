import { supabase } from './src/lib/supabase';

async function main() {
  console.log("Fetching users from Supabase...");
  const { data, error } = await supabase.from('users').select('*');
  if (error) {
    console.error("Error fetching users:", error);
  } else {
    console.log(`Fetched ${data?.length} users:`);
    console.log(JSON.stringify(data, null, 2));
  }
}

main();
