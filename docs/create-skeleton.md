
mkdir -p src/backend-dotnet && cd src/backend-dotnet
dotnet new sln -n EyesWiseFund
dotnet new classlib -n EyesWise.Domain
dotnet new classlib -n EyesWise.Application
dotnet new classlib -n EyesWise.Infrastructure
dotnet new classlib -n EyesWise.RealTime
dotnet new webapi -n EyesWise.Api
dotnet sln add EyesWise.Domain EyesWise.Application EyesWise.Infrastructure EyesWise.RealTime EyesWise.Api


mkdir -p app/{ingestion,stream_processor,analytics,api,core}
touch ../analytics-python/app/__init__.py ../analytics-python/requirements.txt

npx create-next-app@latest ../frontend-nextjs --typescript --tailwind --eslint --app --src-dir
