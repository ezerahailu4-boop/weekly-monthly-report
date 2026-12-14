import { neon } from "@neondatabase/serverless";
import { getDatabaseUrl } from "./db-env.mjs";

const sql = neon(getDatabaseUrl());

const NEW_COMPANIES = [
  { name: "Nelliys", slug: "nelliys" },
  { name: "Soten", slug: "soten" },
  { name: "Nova", slug: "nova" },
];

async function main() {
  console.log("Connecting to Neon database...");

  for (const company of NEW_COMPANIES) {
    const existing = await sql`
      SELECT id, name, slug, is_active
      FROM companies
      WHERE slug = ${company.slug}
      LIMIT 1;
    `;

    let companyId;
    if (existing.length > 0) {
      companyId = existing[0].id;
      console.log(`Already exists: ${existing[0].name} (${existing[0].slug})`);
    } else {
      const inserted = await sql`
        INSERT INTO companies (name, slug, logo_url, is_active)
        VALUES (${company.name}, ${company.slug}, null, true)
        RETURNING id, name, slug;
      `;
      companyId = inserted[0].id;
      console.log(`Added company: ${inserted[0].name} (${inserted[0].slug})`);
    }

    await sql`
      INSERT INTO company_settings (
        company_id,
        window_mode,
        open_day,
        open_time,
        close_day,
        close_time,
        timezone,
        auto_warn_enabled,
        penalty_policy_verified,
        sla_response_days,
        system_name,
        letterhead_config
      )
      VALUES (
        ${companyId},
        'scheduled',
        5,
        '06:00',
        1,
        '04:00',
        'Africa/Addis_Ababa',
        false,
        false,
        3,
        'Directive Follow-up System',
        ${JSON.stringify({
          organizationName: company.name.toUpperCase(),
          divisionSubtitle: "OFFICE OF DIRECTION & REPORT FOLLOW-UP CENTER",
        })}::jsonb
      )
      ON CONFLICT (company_id) DO NOTHING;
    `;
  }

  const allCompanies = await sql`
    SELECT id, name, slug, is_active
    FROM companies
    ORDER BY name ASC;
  `;
  console.log("All companies:", JSON.stringify(allCompanies, null, 2));
}

main().catch((err) => {
  console.error("Failed to add companies:", err);
  process.exit(1);
});
