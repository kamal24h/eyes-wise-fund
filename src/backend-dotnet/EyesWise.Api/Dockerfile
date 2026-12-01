FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

# کپی فایل‌های csproj برای کش شدن لایه Restore
COPY ["EyesWise.Api/EyesWise.Api.csproj", "EyesWise.Api/"]
COPY ["EyesWise.Application/EyesWise.Application.csproj", "EyesWise.Application/"]
COPY ["EyesWise.Domain/EyesWise.Domain.csproj", "EyesWise.Domain/"]
COPY ["EyesWise.Infrastructure/EyesWise.Infrastructure.csproj", "EyesWise.Infrastructure/"]
COPY ["EyesWise.RealTime/EyesWise.RealTime.csproj", "EyesWise.RealTime/"]
RUN dotnet restore "EyesWise.Api/EyesWise.Api.csproj"

COPY . .
RUN dotnet publish "EyesWise.Api/EyesWise.Api.csproj" -c Release -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS final
WORKDIR /app
COPY --from=build /app/publish .
EXPOSE 8080
ENTRYPOINT ["dotnet", "EyesWise.Api.dll"]