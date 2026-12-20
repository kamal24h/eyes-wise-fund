FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# پیکربندی mirror NuGet لیارا (برای تسریع restore)
RUN dotnet nuget add source "https://package-mirror.liara.ir/repository/nuget/index.json" -n LiaraMirror

# کپی تمام فایل‌های csproj برای بهره‌گیری از کش لایه‌های داکر هنگام restore
COPY ["EyesWise.Api/EyesWise.Api.csproj", "EyesWise.Api/"]
COPY ["EyesWise.Application/EyesWise.Application.csproj", "EyesWise.Application/"]
COPY ["EyesWise.Domain/EyesWise.Domain.csproj", "EyesWise.Domain/"]
COPY ["EyesWise.Infrastructure/EyesWise.Infrastructure.csproj", "EyesWise.Infrastructure/"]
COPY ["EyesWise.RealTime/EyesWise.RealTime.csproj", "EyesWise.RealTime/"]

RUN dotnet restore "EyesWise.Api/EyesWise.Api.csproj"

# کپی کل سورس کد backend-dotnet و بیلد نهایی
COPY . .
WORKDIR "/src/EyesWise.Api"
RUN dotnet publish "EyesWise.Api.csproj" -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app
COPY --from=build /app/publish .

# پورت پیش‌فرض کانتینر در .NET 8 به بالا 8080 است اما با تنظیم ASPNETCORE_URLS در docker-compose روی 5000 گوش می‌دهد
# ایجاد کاربر غیرروت برای امنیت بیشتر
# RUN useradd --create-home --uid 1000 appuser && \
#     chown -R appuser:appuser /app

EXPOSE 5000

# اجرا با کاربر غیرروت پیش‌فرض مایکروسافت برای امنیت بیشتر کانتینر
# USER $APP_UID

ENTRYPOINT ["dotnet", "EyesWise.Api.dll"]