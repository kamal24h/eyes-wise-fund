FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# کپی فایل‌های csproj و Restore (نام پروژه‌های خود را در صورت تفاوت تنظیم کنید)
COPY ["EyesWise.Api/EyesWise.Api.csproj", "EyesWise.Api/"]
COPY ["EyesWise.Application/EyesWise.Application.csproj", "EyesWise.Application/"]
COPY ["EyesWise.Domain/EyesWise.Domain.csproj", "EyesWise.Domain/"]
COPY ["EyesWise.Infrastructure/EyesWise.Infrastructure.csproj", "EyesWise.Infrastructure/"]
RUN dotnet restore "EyesWise.Api/EyesWise.Api.csproj"

COPY . .
WORKDIR "/src/EyesWise.Api"
RUN dotnet publish "EyesWise.Api.csproj" -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app
COPY --from=build /app/publish .
EXPOSE 5000
ENTRYPOINT ["dotnet", "EyesWise.Api.dll"]