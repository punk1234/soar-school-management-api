### SOAR SCHOOL-MANAGEMENT API (ASSESSMENT)
- Cloned from https://github.com/qantra-io/axion

### TASK UPDATES HIGHLIGHTS
- On npm install, `glob` package was automatically removed from package-lock.json since it's not is package.json
- Add `.env.example` for easy context on environment variables used

### OBSERVATIONS/IMPROVEMENTS
- Some code statements/expressions do not end with semi-colon, while some end with semi-colon (align for consistency)
- Linting updates for consistent formatting (there also exists empty-lines with un-wanted spaces)
- A number of errors using `console.log(...)` could use `console.error(...)` instead - or a logger for future improvements
- The default access/refresh tokens TTL are too long (can reduce the values to support better security concerns)

### NOTES
- If not .env `SERVICE_NAME` is set, then it will default to package.json name
- `tweetnacl` and `tweetnacl-util` npm packages are not in package.json
- Duplicate `Token.manager.js` files in `managers` directory

### TODOs (TO BE REMOVED AFTER COMPLETION)
- School names can have "Abdek" and "ABDEK" name even with DB UNIQUE INDEX
- Looks like server errors return 400 http status in response
- Clean-up validations
- `gt` did not seem to work while using pineapple for validation
- `getClassroom` handler populates school using populate (why not use aggregate)
- Using `$facet` for list entity handlers
- Soft deletes makes query/implementation more tricky (where should I use soft-delete)
- Server errors getting returned as 400 -- needs custom code (rather than logging server errors, return "server error, please try again")
- 
